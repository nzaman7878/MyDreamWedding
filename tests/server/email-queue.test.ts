// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { DELETE as archiveEventHandler } from "../../src/app/api/events/[eventId]/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { DELETE as deleteGuestHandler } from "../../src/app/api/guests/[guestId]/route";
import { POST as sendOneInvitationHandler } from "../../src/app/api/guests/[guestId]/send-invitation/route";
import { POST as sendOneReminderHandler } from "../../src/app/api/guests/[guestId]/send-reminder/route";
import { POST as sendBulkInvitationsHandler } from "../../src/app/api/guests/actions/send-invitations/route";
import { POST as sendBulkRemindersHandler } from "../../src/app/api/guests/actions/send-reminders/route";
import { POST as createGuestHandler } from "../../src/app/api/guests/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getEmailJobModel } from "../../src/modules/email-jobs/models";
import { renderEmailJob } from "../../src/modules/email-jobs/service";
import { getGuestModel } from "../../src/modules/guests/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_email_queue_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "email-queue-test-hmac-secret-at-least-32-chars",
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
  if (body !== undefined) {
    headers.set("content-type", "application/json");
  }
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
        location: { city: "Udaipur", state: "Rajasthan" },
      },
      cookie,
    ),
  );
  const wedding = (await wedRes.json()).data;
  return { cookie, wedding };
}

describe("email queue and templates", () => {
  test("creates required indexes and enqueues single invitation & reminder idempotently without storing tokens", async () => {
    const { cookie } = await setupWedding("single-q");
    await getEmailJobModel().init();

    const indexes = await getEmailJobModel().collection.indexes();
    expect(indexes.find((i) => i.key?.idempotencyKey === 1)?.unique).toBe(true);
    expect(indexes.some((i) => i.key?.status === 1 && i.key?.nextAttemptAt === 1)).toBe(true);
    expect(indexes.some((i) => i.key?.weddingId === 1 && i.key?.batchId === 1)).toBe(true);

    const withEmail = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Vikram <VIP> Patel", email: "vikram@example.com", maxGuests: 3 },
            cookie,
          ),
        )
      ).json()
    ).data;

    const noEmail = (
      await (
        await createGuestHandler(makeJson("/api/guests", "POST", { name: "No Email" }, cookie))
      ).json()
    ).data;

    // Missing email rejected
    expect(
      (
        await sendOneInvitationHandler(
          makeJson(`/api/guests/${noEmail.id}/send-invitation`, "POST", undefined, cookie),
          { params: Promise.resolve({ guestId: noEmail.id }) },
        )
      ).status,
    ).toBe(400);

    // Enqueue single invitation twice -> only 1 job created
    const inv1 = await sendOneInvitationHandler(
      makeJson(`/api/guests/${withEmail.id}/send-invitation`, "POST", undefined, cookie),
      { params: Promise.resolve({ guestId: withEmail.id }) },
    );
    expect(inv1.status).toBe(202);
    expect(inv1.headers.get("cache-control")).toBe("no-store");
    const inv1Body = (await inv1.json()).data;
    expect(inv1Body).toMatchObject({ jobsCreated: 1, skippedDuplicate: 0 });
    expect(inv1Body.batchId).toMatch(/^batch_/);

    const inv2 = await sendOneInvitationHandler(
      makeJson(`/api/guests/${withEmail.id}/send-invitation`, "POST", undefined, cookie),
      { params: Promise.resolve({ guestId: withEmail.id }) },
    );
    expect(inv2.status).toBe(202);
    expect((await inv2.json()).data).toMatchObject({
      batchId: null,
      jobsCreated: 0,
      skippedDuplicate: 1,
    });

    // Stored job must never contain the guest's raw invitationToken
    const guestDoc = await getGuestModel()
      .findById(withEmail.id)
      .select("+invitationToken")
      .lean();
    const jobDoc = await getEmailJobModel().findOne({ guestId: withEmail.id }).lean();
    expect(JSON.stringify(jobDoc)).not.toContain(guestDoc!.invitationToken);

    // Reminder enqueue succeeds while PENDING and deduplicates repeat calls
    const rem1 = await sendOneReminderHandler(
      makeJson(`/api/guests/${withEmail.id}/send-reminder`, "POST", undefined, cookie),
      { params: Promise.resolve({ guestId: withEmail.id }) },
    );
    expect(rem1.status).toBe(202);
    expect((await rem1.json()).data.jobsCreated).toBe(1);

    const rem2 = await sendOneReminderHandler(
      makeJson(`/api/guests/${withEmail.id}/send-reminder`, "POST", undefined, cookie),
      { params: Promise.resolve({ guestId: withEmail.id }) },
    );
    expect(rem2.status).toBe(202);
    expect((await rem2.json()).data).toMatchObject({ jobsCreated: 0, skippedDuplicate: 1 });

    // Once guest responds ATTENDING, reminder enqueue returns 409 CONFLICT
    await getGuestModel().updateOne(
      { _id: new Types.ObjectId(withEmail.id) },
      { $set: { rsvpStatus: "ATTENDING", attendingCount: 2 } },
    );
    expect(
      (
        await sendOneReminderHandler(
          makeJson(`/api/guests/${withEmail.id}/send-reminder`, "POST", undefined, cookie),
          { params: Promise.resolve({ guestId: withEmail.id }) },
        )
      ).status,
    ).toBe(409);

    expect(await getEmailJobModel().countDocuments({})).toBe(2);
  }, 25_000);

  test("enforces bulk eligibility, rejects foreign IDs atomically, cancels pending jobs on delete, and renders safe templates", async () => {
    const wedA = await setupWedding("bulk-a");
    const wedB = await setupWedding("bulk-b");

    const activeEvent = (
      await (
        await createEventHandler(
          makeJson(
            "/api/events",
            "POST",
            { name: "Sangeet", type: "SANGEET", startsAt: "2027-02-13T13:30:00.000Z" },
            wedA.cookie,
          ),
        )
      ).json()
    ).data;
    const archivedEvent = (
      await (
        await createEventHandler(
          makeJson(
            "/api/events",
            "POST",
            { name: "Old Haldi", type: "HALDI", startsAt: "2027-02-12T05:00:00.000Z" },
            wedA.cookie,
          ),
        )
      ).json()
    ).data;

    const unsentGuest = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            {
              name: "Ananya <script>alert(1)</script>",
              email: "ananya@example.com",
              maxGuests: 2,
              invitedEventIds: [activeEvent.id, archivedEvent.id],
            },
            wedA.cookie,
          ),
        )
      ).json()
    ).data;
    const respondedGuest = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Kabir", email: "kabir@example.com" },
            wedA.cookie,
          ),
        )
      ).json()
    ).data;
    const missingEmailGuest = (
      await (
        await createGuestHandler(makeJson("/api/guests", "POST", { name: "NoMail" }, wedA.cookie))
      ).json()
    ).data;
    const foreignGuest = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Foreign", email: "foreign@example.com" },
            wedB.cookie,
          ),
        )
      ).json()
    ).data;

    // Archive Old Haldi; mark Kabir as already sent & ATTENDING
    await archiveEventHandler(
      makeJson(`/api/events/${archivedEvent.id}`, "DELETE", undefined, wedA.cookie),
      { params: Promise.resolve({ eventId: archivedEvent.id }) },
    );
    await getGuestModel().updateOne(
      { _id: new Types.ObjectId(respondedGuest.id) },
      { $set: { invitationSentAt: new Date(), rsvpStatus: "ATTENDING", attendingCount: 1 } },
    );

    // Foreign guest ID in SELECTED batch rejects entire request before creating any jobs
    const foreignRes = await sendBulkInvitationsHandler(
      makeJson(
        "/api/guests/actions/send-invitations",
        "POST",
        { scope: "SELECTED", guestIds: [unsentGuest.id, foreignGuest.id] },
        wedA.cookie,
      ),
    );
    expect(foreignRes.status).toBe(400);
    expect(await getEmailJobModel().countDocuments({})).toBe(0);

    // ALL_UNSENT skips Kabir (already sent) and NoMail (missing email)
    const bulkInvRes = await sendBulkInvitationsHandler(
      makeJson("/api/guests/actions/send-invitations", "POST", { scope: "ALL_UNSENT" }, wedA.cookie),
    );
    expect(bulkInvRes.status).toBe(202);
    expect((await bulkInvRes.json()).data).toMatchObject({
      jobsCreated: 1,
      skippedMissingEmail: 1,
      skippedIneligible: 0,
      skippedDuplicate: 0,
    });

    // Repeat ALL_UNSENT creates 0 duplicates
    const repeatBulk = await sendBulkInvitationsHandler(
      makeJson("/api/guests/actions/send-invitations", "POST", { scope: "ALL_UNSENT" }, wedA.cookie),
    );
    expect((await repeatBulk.json()).data).toMatchObject({
      batchId: null,
      jobsCreated: 0,
      skippedDuplicate: 1,
    });

    // SELECTED reminders exclude responded (Kabir) and missing-email (NoMail)
    const bulkRemRes = await sendBulkRemindersHandler(
      makeJson(
        "/api/guests/actions/send-reminders",
        "POST",
        {
          scope: "SELECTED",
          guestIds: [unsentGuest.id, respondedGuest.id, missingEmailGuest.id],
        },
        wedA.cookie,
      ),
    );
    expect(bulkRemRes.status).toBe(202);
    expect((await bulkRemRes.json()).data).toMatchObject({
      jobsCreated: 1,
      skippedMissingEmail: 1,
      skippedIneligible: 1,
      skippedDuplicate: 0,
    });

    // Render live invitation template: escapes HTML and excludes archived event
    const invJob = await getEmailJobModel()
      .findOne({ guestId: unsentGuest.id, type: "GUEST_INVITATION" })
      .lean();
    const rendered = await renderEmailJob(invJob!);
    expect(rendered).not.toBeNull();
    expect(rendered!.html).not.toContain("<script>");
    expect(rendered!.html).toContain("&lt;script&gt;");
    expect(rendered!.html).toContain("Sangeet");
    expect(rendered!.html).not.toContain("Old Haldi");
    expect(rendered!.text).toContain("https://mydreamwedding.example/invite/");

    // Deleting guest cancels its pending email jobs
    await deleteGuestHandler(
      makeJson(`/api/guests/${unsentGuest.id}`, "DELETE", undefined, wedA.cookie),
      { params: Promise.resolve({ guestId: unsentGuest.id }) },
    );
    const statuses = (
      await getEmailJobModel().find({ guestId: unsentGuest.id }).select("status").lean()
    ).map((j) => j.status);
    expect(statuses).toEqual(["CANCELLED", "CANCELLED"]);
  }, 25_000);
});
