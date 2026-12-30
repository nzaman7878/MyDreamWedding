// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as history } from "../../src/app/api/email-batches/route";
import { GET as getBatchHandler } from "../../src/app/api/email-batches/[batchId]/route";
import { POST as retryFailedBatchHandler } from "../../src/app/api/email-batches/[batchId]/retry-failed/route";
import { POST as sendBulkInvitationsHandler } from "../../src/app/api/guests/actions/send-invitations/route";
import { POST as createGuestHandler } from "../../src/app/api/guests/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getEmailJobModel } from "../../src/modules/email-jobs/models";
import { processEmailJobs } from "../../src/modules/email-jobs/worker";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_email_batches_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "batches-test-hmac-secret-at-least-32-chars",
    RESEND_API_KEY: "re_test_key",
    EMAIL_FROM: "invites@mydreamwedding.example",
  }),
}));

const ORIGIN = "https://mydreamwedding.example";
let replica: MongoMemoryReplSet;

beforeAll(async () => {
  const localBinary = "C:/Program Files/MongoDB/Server/6.0/bin/mongod.exe";
  const systemBinary =
    process.env.MONGOMS_SYSTEM_BINARY ||
    (process.platform === "win32" && existsSync(localBinary) ? localBinary : undefined);
  replica = await MongoMemoryReplSet.create({
    binary: { systemBinary },
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
}, 180_000);

afterAll(async () => {
  await mongoose.disconnect();
  await replica?.stop();
}, 30_000);

beforeEach(async () => {
  vi.restoreAllMocks();
  if (mongoose.connection.readyState === 1) {
    const db = mongoose.connection.db!;
    await Promise.all([
      db.collection("users").deleteMany({}),
      db.collection("sessions").deleteMany({}),
      db.collection("weddings").deleteMany({}),
      db.collection("wedding_memberships").deleteMany({}),
      db.collection("events").deleteMany({}),
      db.collection("guests").deleteMany({}),
      db.collection("email_jobs").deleteMany({}),
      db.collection("rate_limit_counters").deleteMany({}),
    ]);
  }
});

function makeJson(url: string, method: string, body?: unknown, cookie?: string) {
  const headers = new Headers({ origin: ORIGIN });
  if (body !== undefined) headers.set("content-type", "application/json");
  if (cookie) headers.set("cookie", cookie);
  return new Request(`${ORIGIN}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function setupWedding(prefix: string) {
  const signupRes = await signupHandler(
    makeJson("/api/auth/signup", "POST", {
      name: "Meera Kapoor",
      email: `${prefix}@example.com`,
      password: "StrongPassword123",
    }),
  );
  const cookie = signupRes.headers.get("set-cookie")!.split(";", 1)[0]!;
  const wedRes = await createWeddingHandler(
    makeJson(
      "/api/wedding",
      "POST",
      {
        brideName: "Meera",
        groomName: "Aarav",
        weddingDate: "2027-02-14",
        timeZone: "Asia/Kolkata",
        location: { city: "Udaipur" },
      },
      cookie,
    ),
  );
  const wedding = (await wedRes.json()).data;
  return { cookie, wedding };
}

describe("email batch progress and retry-failed APIs", () => {
  test("reports mixed outcomes, denies foreign wedding access, and retries only FAILED jobs without resending SENT recipients", async () => {
    const wedA = await setupWedding("batch-a");
    const wedB = await setupWedding("batch-b");

    await createGuestHandler(
      makeJson(
        "/api/guests",
        "POST",
        { name: "Success Guest", email: "ok@example.com" },
        wedA.cookie,
      ),
    );
    await createGuestHandler(
      makeJson(
        "/api/guests",
        "POST",
        { name: "Fail Guest", email: "fail@example.com" },
        wedA.cookie,
      ),
    );

    const enqueueRes = await sendBulkInvitationsHandler(
      makeJson("/api/guests/actions/send-invitations", "POST", { scope: "ALL_UNSENT" }, wedA.cookie),
    );
    const { batchId } = (await enqueueRes.json()).data as { batchId: string };
    const batches = await history(makeJson("/api/email-batches", "GET", undefined, wedA.cookie));
    expect(batches.headers.get("cache-control")).toBe("no-store");
    expect((await batches.json()).data).toEqual([
      { batchId, type: "GUEST_INVITATION", createdAt: expect.any(String), total: 2, failed: 0 },
    ]);
    const other = await history(makeJson("/api/email-batches", "GET", undefined, wedB.cookie));
    expect((await other.json()).data).toEqual([]);

    // Unauthenticated & foreign wedding denied
    expect(
      (
        await getBatchHandler(makeJson(`/api/email-batches/${batchId}`, "GET"), {
          params: Promise.resolve({ batchId }),
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await getBatchHandler(
          makeJson(`/api/email-batches/${batchId}`, "GET", undefined, wedB.cookie),
          { params: Promise.resolve({ batchId }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await retryFailedBatchHandler(
          makeJson(`/api/email-batches/${batchId}/retry-failed`, "POST", undefined, wedB.cookie),
          { params: Promise.resolve({ batchId }) },
        )
      ).status,
    ).toBe(404);

    // Force Fail Guest into terminal FAILED and Success Guest into SENT
    await getEmailJobModel().updateOne(
      { batchId, recipientEmail: "ok@example.com" },
      { $set: { status: "SENT", sentAt: new Date(), providerMessageId: "re_ok_1" } },
    );
    await getEmailJobModel().updateOne(
      { batchId, recipientEmail: "fail@example.com" },
      {
        $set: {
          status: "FAILED",
          attempts: 3,
          lastError: "Temporary provider failure",
        },
      },
    );

    const statusRes = await getBatchHandler(
      makeJson(`/api/email-batches/${batchId}`, "GET", undefined, wedA.cookie),
      { params: Promise.resolve({ batchId }) },
    );
    expect(statusRes.status).toBe(200);
    expect(statusRes.headers.get("cache-control")).toBe("no-store");
    expect((await statusRes.json()).data).toEqual({
      batchId,
      total: 2,
      pending: 0,
      processing: 0,
      sent: 1,
      failed: 1,
      cancelled: 0,
      completed: true,
    });

    // Retry failed resets ONLY the FAILED job
    const retryRes = await retryFailedBatchHandler(
      makeJson(`/api/email-batches/${batchId}/retry-failed`, "POST", undefined, wedA.cookie),
      { params: Promise.resolve({ batchId }) },
    );
    expect(retryRes.status).toBe(200);
    expect((await retryRes.json()).data).toEqual({
      retriedCount: 1,
      batch: {
        batchId,
        total: 2,
        pending: 1,
        processing: 0,
        sent: 1,
        failed: 0,
        cancelled: 0,
        completed: false,
      },
    });

    // Worker processes ONLY fail@example.com, skipping ok@example.com completely
    const sentRecipients: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body)) as { to: string[] };
      sentRecipients.push(parsed.to[0]!);
      return new Response(JSON.stringify({ id: "re_retry_ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const processed = await processEmailJobs({ batchSize: 10, workerId: "retry-worker" });
    expect(processed).toMatchObject({ claimed: 1, sent: 1, failed: 0 });
    expect(sentRecipients).toEqual(["fail@example.com"]);

    const finalStatus = (
      await (
        await getBatchHandler(
          makeJson(`/api/email-batches/${batchId}`, "GET", undefined, wedA.cookie),
          { params: Promise.resolve({ batchId }) },
        )
      ).json()
    ).data;
    expect(finalStatus).toMatchObject({ total: 2, sent: 2, failed: 0, pending: 0, completed: true });
  }, 25_000);
});
