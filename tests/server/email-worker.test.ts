// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { POST as createGuestHandler } from "../../src/app/api/guests/route";
import { GET as processEmailsCronHandler } from "../../src/app/api/internal/cron/process-emails/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getEmailJobModel } from "../../src/modules/email-jobs/models";
import {
  enqueueSingleGuestInvitation,
  enqueueSingleGuestReminder,
} from "../../src/modules/email-jobs/service";
import {
  getQueueLagSeconds,
  EMAIL_RETRY_DELAYS_MS,
  EMAIL_STALE_LOCK_TIMEOUT_MS,
  processEmailJobs,
} from "../../src/modules/email-jobs/worker";
import { getGuestModel } from "../../src/modules/guests/models";

const CRON_SECRET = "worker-test-cron-secret-at-least-32-characters";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_email_worker_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "worker-test-hmac-secret-at-least-32-chars",
    CRON_SECRET,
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

describe("email delivery worker and cron endpoint", () => {
  test("authenticates cron requests strictly via Bearer CRON_SECRET", async () => {
    const noAuth = await processEmailsCronHandler(
      new Request(`${ORIGIN}/api/internal/cron/process-emails`, { method: "GET" }),
    );
    expect(noAuth.status).toBe(401);
    expect(noAuth.headers.get("cache-control")).toBe("no-store");

    const badAuth = await processEmailsCronHandler(
      new Request(`${ORIGIN}/api/internal/cron/process-emails`, {
        method: "GET",
        headers: { authorization: "Bearer wrong-secret" },
      }),
    );
    expect(badAuth.status).toBe(401);

    const { cookie, wedding } = await setupWedding("cron-auth");
    const guest = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Vikram Patel", email: "vikram@example.com" },
            cookie,
          ),
        )
      ).json()
    ).data;
    await enqueueSingleGuestInvitation(wedding.id, guest.id);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "re_msg_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    expect(await getQueueLagSeconds(new Date(Date.now() + 1800_000))).toBeGreaterThanOrEqual(1800);
    const okRes = await processEmailsCronHandler(
      new Request(`${ORIGIN}/api/internal/cron/process-emails`, {
        method: "GET",
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store");
    expect((await okRes.json()).data).toMatchObject({
      lagSeconds: 0,
      attention: false,
      claimed: 1,
      sent: 1,
      retried: 0,
      failed: 0,
      cancelled: 0,
    });

    const updatedGuest = await getGuestModel().findById(guest.id).lean();
    expect(updatedGuest?.invitationSentAt).toBeTruthy();
  }, 25_000);

  test("prevents duplicate sends under overlapping workers, respects bounded batchSize, and updates reminder counters", async () => {
    const { cookie, wedding } = await setupWedding("overlap");
    const guestIds: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const g = (
        await (
          await createGuestHandler(
            makeJson(
              "/api/guests",
              "POST",
              { name: `Guest ${i}`, email: `guest${i}@example.com` },
              cookie,
            ),
          )
        ).json()
      ).data;
      guestIds.push(g.id);
      await enqueueSingleGuestReminder(wedding.id, g.id);
    }

    let sendCount = 0;
    const sentTo = new Set<string>();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body)) as { to: string[] };
      sentTo.add(parsed.to[0]!);
      sendCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return new Response(JSON.stringify({ id: `re_msg_${sendCount}` }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    // Run bounded batch of 2 first -> exactly 2 sent
    expect((await processEmailJobs({ timeBudgetMs: 0 })).claimed).toBe(0);
    const bounded = await processEmailJobs({ batchSize: 2, workerId: "worker-bound" });
    expect(bounded).toMatchObject({ claimed: 2, sent: 2 });

    // Run two overlapping workers for remaining 3 jobs
    const [wA, wB] = await Promise.all([
      processEmailJobs({ batchSize: 5, workerId: "worker-a" }),
      processEmailJobs({ batchSize: 5, workerId: "worker-b" }),
    ]);
    expect(wA.sent + wB.sent).toBe(3);
    expect(sendCount).toBe(5);
    expect(sentTo.size).toBe(5);

    const guests = await getGuestModel().find({ _id: { $in: guestIds } }).lean();
    for (const guest of guests) {
      expect(guest.reminderCount).toBe(1);
      expect(guest.lastReminderSentAt).toBeTruthy();
    }
  }, 25_000);

  test("applies retry backoff on timeouts, marks exhausted retries FAILED, recovers stale leases, and cancels ineligible jobs", async () => {
    const { cookie, wedding } = await setupWedding("retry");
    const retryGuest = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Retry Guest", email: "retry@example.com" },
            cookie,
          ),
        )
      ).json()
    ).data;
    const staleRecoverGuest = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Stale Recover", email: "recover@example.com" },
            cookie,
          ),
        )
      ).json()
    ).data;
    const staleExhaustedGuest = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Stale Exhausted", email: "exhausted@example.com" },
            cookie,
          ),
        )
      ).json()
    ).data;
    const cancelledGuest = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Already Responded", email: "responded@example.com" },
            cookie,
          ),
        )
      ).json()
    ).data;

    const t0 = new Date("2027-01-10T10:00:00.000Z");
    await enqueueSingleGuestInvitation(wedding.id, retryGuest.id, { now: t0 });
    await enqueueSingleGuestReminder(wedding.id, cancelledGuest.id, { now: t0 });

    // Guest responds ATTENDING before worker executes the queued reminder
    await getGuestModel().updateOne(
      { _id: new Types.ObjectId(cancelledGuest.id) },
      { $set: { rsvpStatus: "ATTENDING", attendingCount: 1 } },
    );

    // Seed two stale PROCESSING jobs (one recoverable, one at max attempts)
    const staleTime = new Date(t0.getTime() - EMAIL_STALE_LOCK_TIMEOUT_MS - 1000);
    await getEmailJobModel().create([
      {
        weddingId: new Types.ObjectId(wedding.id),
        type: "GUEST_INVITATION",
        guestId: new Types.ObjectId(staleRecoverGuest.id),
        recipientEmail: "recover@example.com",
        status: "PROCESSING",
        batchId: "batch_stale",
        idempotencyKey: "stale_recover_key",
        attempts: 1,
        nextAttemptAt: staleTime,
        lockedAt: staleTime,
        lockId: "dead-worker-1",
      },
      {
        weddingId: new Types.ObjectId(wedding.id),
        type: "GUEST_INVITATION",
        guestId: new Types.ObjectId(staleExhaustedGuest.id),
        recipientEmail: "exhausted@example.com",
        status: "PROCESSING",
        batchId: "batch_stale",
        idempotencyKey: "stale_exhausted_key",
        attempts: 3,
        nextAttemptAt: staleTime,
        lockedAt: staleTime,
        lockId: "dead-worker-2",
      },
    ]);

    // First attempt: Resend times out for retryGuest, succeeds for recovered stale job
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body)) as { to: string[] };
      if (parsed.to[0] === "retry@example.com") {
        throw new Error("Request timed out");
      }
      return new Response(JSON.stringify({ id: "re_recovered" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const run1 = await processEmailJobs({ now: t0, workerId: "w1" });
    expect(run1).toMatchObject({
      recovered: 1,
      staleFailed: 1,
      claimed: 3,
      sent: 1,
      retried: 1,
      failed: 0,
      cancelled: 1,
    });

    expect((await getEmailJobModel().findOne({ guestId: staleExhaustedGuest.id }).lean())?.status).toBe(
      "FAILED",
    );
    expect((await getEmailJobModel().findOne({ guestId: staleRecoverGuest.id }).lean())?.status).toBe(
      "SENT",
    );
    expect((await getEmailJobModel().findOne({ guestId: cancelledGuest.id }).lean())?.status).toBe(
      "CANCELLED",
    );

    const retryAfter1 = await getEmailJobModel().findOne({ guestId: retryGuest.id }).lean();
    expect(retryAfter1?.status).toBe("PENDING");
    expect(retryAfter1?.attempts).toBe(1);
    expect(retryAfter1?.nextAttemptAt.getTime()).toBe(t0.getTime() + EMAIL_RETRY_DELAYS_MS[0]);

    // Before backoff elapses -> nothing claimed
    const earlyRun = await processEmailJobs({
      now: new Date(t0.getTime() + EMAIL_RETRY_DELAYS_MS[0] - 1000),
      workerId: "w-early",
    });
    expect(earlyRun.claimed).toBe(0);

    // Attempt 2 fails -> +30 min backoff
    const t2 = new Date(t0.getTime() + EMAIL_RETRY_DELAYS_MS[0]);
    const run2 = await processEmailJobs({ now: t2, workerId: "w2" });
    expect(run2).toMatchObject({ claimed: 1, retried: 1, failed: 0 });

    const retryAfter2 = await getEmailJobModel().findOne({ guestId: retryGuest.id }).lean();
    expect(retryAfter2?.attempts).toBe(2);
    expect(retryAfter2?.nextAttemptAt.getTime()).toBe(t2.getTime() + EMAIL_RETRY_DELAYS_MS[1]);

    // Attempt 3 fails -> terminal FAILED
    const t3 = new Date(t2.getTime() + EMAIL_RETRY_DELAYS_MS[1]);
    const run3 = await processEmailJobs({ now: t3, workerId: "w3" });
    expect(run3).toMatchObject({ claimed: 1, retried: 0, failed: 1 });

    const retryAfter3 = await getEmailJobModel().findOne({ guestId: retryGuest.id }).lean();
    expect(retryAfter3?.status).toBe("FAILED");
    expect(retryAfter3?.attempts).toBe(3);
    expect(retryAfter3?.lockedAt).toBeNull();
    expect(retryAfter3?.lastError).toBeTruthy();
  }, 25_000);
});
