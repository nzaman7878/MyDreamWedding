import "server-only";
import { Types } from "mongoose";
import { normalizeEmail } from "@/modules/auth/schemas";
import { cancelPendingEmailJobsForGuest } from "@/modules/email-jobs/service";
import { getEventModel } from "@/modules/events/models";
import { connectDB } from "@/server/db/mongoose";
import { conflictError, notFoundError, validationError } from "@/server/http/errors";
import { buildPagePagination, getPageSkip } from "@/server/http/pagination";
import { type PagePagination } from "@/server/http/response";
import { generateToken } from "@/server/security/crypto";
import { type GuestDocument, type RsvpStatus, getGuestModel } from "./models";
import { type CreateGuestInput, type ListGuestsQuery, type UpdateGuestInput } from "./schemas";

export interface GuestEventSummary {
  id: string;
  name: string;
  startsAt: string;
  archivedAt: string | null;
}

export interface GuestSummary {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  maxGuests: number;
  invitedEventIds: string[];
  invitedEvents: GuestEventSummary[];
  notes: string | null;
  invitationSentAt: string | null;
  lastReminderSentAt: string | null;
  reminderCount: number;
  rsvpStatus: RsvpStatus;
  attendingCount: number | null;
  rsvpUpdatedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function hydrateGuests(
  weddingObjectId: Types.ObjectId,
  docs: GuestDocument[],
): Promise<GuestSummary[]> {
  if (docs.length === 0) return [];

  const uniqueEventIds = Array.from(
    new Set(
      docs.flatMap((doc) => doc.invitedEventIds.map((id) => id.toString())),
    ),
  ).map((id) => new Types.ObjectId(id));

  const Event = getEventModel();
  const events =
    uniqueEventIds.length > 0
      ? await Event.find({ _id: { $in: uniqueEventIds }, weddingId: weddingObjectId })
          .select("_id name startsAt archivedAt")
          .sort({ startsAt: 1, _id: 1 })
          .lean()
      : [];

  const eventById = new Map(events.map((e) => [e._id.toString(), e]));

  return docs.map((doc) => {
    const invitedEventIds = doc.invitedEventIds.map((id) => id.toString());
    const invitedEvents: GuestEventSummary[] = invitedEventIds
      .map((id) => eventById.get(id))
      .filter((event): event is NonNullable<typeof event> => event !== undefined)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .map((event) => ({
        id: event._id.toString(),
        name: event.name,
        startsAt: event.startsAt.toISOString(),
        archivedAt: event.archivedAt ? event.archivedAt.toISOString() : null,
      }));

    return {
      id: doc._id.toString(),
      name: doc.name,
      email: doc.email,
      phone: doc.phone,
      maxGuests: doc.maxGuests,
      invitedEventIds,
      invitedEvents,
      notes: doc.notes,
      invitationSentAt: doc.invitationSentAt ? doc.invitationSentAt.toISOString() : null,
      lastReminderSentAt: doc.lastReminderSentAt ? doc.lastReminderSentAt.toISOString() : null,
      reminderCount: doc.reminderCount,
      rsvpStatus: doc.rsvpStatus,
      attendingCount: doc.attendingCount,
      rsvpUpdatedAt: doc.rsvpUpdatedAt ? doc.rsvpUpdatedAt.toISOString() : null,
      version: doc.version,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  });
}

async function assertActiveEventIds(
  weddingObjectId: Types.ObjectId,
  eventIds: string[],
): Promise<Types.ObjectId[]> {
  if (eventIds.length === 0) return [];
  const objectIds = eventIds.map((id) => new Types.ObjectId(id));
  const Event = getEventModel();
  const activeCount = await Event.countDocuments({
    _id: { $in: objectIds },
    weddingId: weddingObjectId,
    archivedAt: null,
  });
  if (activeCount !== objectIds.length) {
    throw validationError("Invalid invited events", {
      invitedEventIds: "Select only active events from this wedding",
    });
  }
  return objectIds;
}

export async function listGuests(
  weddingId: string,
  query: ListGuestsQuery,
): Promise<{ data: GuestSummary[]; pagination: PagePagination }> {
  await connectDB();
  const Guest = getGuestModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const filter: Record<string, unknown> = { weddingId: weddingObjectId };
  if (query.rsvpStatus) filter.rsvpStatus = query.rsvpStatus;
  if (query.eventId) filter.invitedEventIds = new Types.ObjectId(query.eventId);
  if (query.invitationSent === true) {
    filter.invitationSentAt = { $ne: null };
  } else if (query.invitationSent === false) {
    filter.invitationSentAt = null;
  }

  if (query.search && query.search.length > 0) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ name: pattern }, { emailNormalized: pattern }, { phone: pattern }];
  }

  const skip = getPageSkip(query.page, query.limit);
  const [total, docs] = await Promise.all([
    Guest.countDocuments(filter),
    Guest.find(filter)
      .sort({ name: 1, _id: 1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
  ]);

  const data = await hydrateGuests(weddingObjectId, docs);
  return {
    data,
    pagination: buildPagePagination(query.page, query.limit, total),
  };
}

export async function createGuest(
  weddingId: string,
  input: CreateGuestInput,
): Promise<GuestSummary> {
  await connectDB();
  const Guest = getGuestModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const eventObjectIds = await assertActiveEventIds(weddingObjectId, input.invitedEventIds);
  const email = input.email ?? null;
  const emailNormalized = email ? normalizeEmail(email) : null;
  const invitationToken = generateToken(32);

  const created = await Guest.create({
    weddingId: weddingObjectId,
    name: input.name,
    email,
    emailNormalized,
    phone: input.phone ?? null,
    maxGuests: input.maxGuests,
    invitedEventIds: eventObjectIds,
    notes: input.notes ?? null,
    invitationToken,
    invitationSentAt: null,
    lastReminderSentAt: null,
    reminderCount: 0,
    rsvpStatus: "PENDING",
    attendingCount: null,
    rsvpUpdatedAt: null,
    version: 0,
  });

  const [hydrated] = await hydrateGuests(weddingObjectId, [created]);
  return hydrated!;
}

export async function getGuestById(weddingId: string, guestId: string): Promise<GuestSummary> {
  await connectDB();
  const Guest = getGuestModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const doc = await Guest.findOne({
    _id: new Types.ObjectId(guestId),
    weddingId: weddingObjectId,
  }).lean();
  if (!doc) {
    throw notFoundError("Guest was not found.");
  }

  const [hydrated] = await hydrateGuests(weddingObjectId, [doc]);
  return hydrated!;
}

export async function updateGuest(
  weddingId: string,
  guestId: string,
  input: UpdateGuestInput,
): Promise<GuestSummary> {
  await connectDB();
  const Guest = getGuestModel();
  const weddingObjectId = new Types.ObjectId(weddingId);
  const guestObjectId = new Types.ObjectId(guestId);

  const current = await Guest.findOne({
    _id: guestObjectId,
    weddingId: weddingObjectId,
  }).lean();
  if (!current) {
    throw notFoundError("Guest was not found.");
  }

  if (input.expectedVersion !== undefined && input.expectedVersion !== current.version) {
    throw conflictError("This guest record was updated by someone else. Reload and try again.");
  }

  if (
    input.maxGuests !== undefined &&
    current.attendingCount !== null &&
    input.maxGuests < current.attendingCount
  ) {
    throw conflictError(
      `Maximum guests cannot be less than the ${current.attendingCount} already confirmed attending.`,
      "GUEST_LIMIT_EXCEEDED",
    );
  }

  const updateFields: Record<string, unknown> = {};
  if (input.name !== undefined) updateFields.name = input.name;
  if (input.email !== undefined) {
    updateFields.email = input.email;
    updateFields.emailNormalized = input.email ? normalizeEmail(input.email) : null;
  }
  if (input.phone !== undefined) updateFields.phone = input.phone;
  if (input.maxGuests !== undefined) updateFields.maxGuests = input.maxGuests;
  if (input.notes !== undefined) updateFields.notes = input.notes;

  if (input.invitedEventIds !== undefined) {
    const existingSet = new Set(current.invitedEventIds.map((id) => id.toString()));
    const newlyAddedIds = input.invitedEventIds.filter((id) => !existingSet.has(id));
    await assertActiveEventIds(weddingObjectId, newlyAddedIds);
    updateFields.invitedEventIds = input.invitedEventIds.map((id) => new Types.ObjectId(id));
  }

  const filter: Record<string, unknown> = {
    _id: guestObjectId,
    weddingId: weddingObjectId,
    version: current.version,
  };
  if (input.maxGuests !== undefined) {
    filter.$or = [{ attendingCount: null }, { attendingCount: { $lte: input.maxGuests } }];
  }

  const updated = await Guest.findOneAndUpdate(
    filter,
    { $set: updateFields, $inc: { version: 1 } },
    { returnDocument: "after", runValidators: true },
  ).lean();

  if (!updated) {
    throw conflictError("This guest record changed concurrently. Reload and try again.");
  }

  const [hydrated] = await hydrateGuests(weddingObjectId, [updated]);
  return hydrated!;
}

export async function deleteGuest(weddingId: string, guestId: string): Promise<void> {
  await connectDB();
  const Guest = getGuestModel();

  const deleted = await Guest.findOneAndDelete({
    _id: new Types.ObjectId(guestId),
    weddingId: new Types.ObjectId(weddingId),
  }).lean();
  if (!deleted) {
    throw notFoundError("Guest was not found.");
  }
  await cancelPendingEmailJobsForGuest(weddingId, guestId);
}

export async function getInvitedGuestCountsByEvent(
  weddingId: string,
): Promise<Map<string, number>> {
  await connectDB();
  const Guest = getGuestModel();
  const rows = await Guest.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { weddingId: new Types.ObjectId(weddingId) } },
    { $unwind: "$invitedEventIds" },
    { $group: { _id: "$invitedEventIds", count: { $sum: 1 } } },
  ]);

  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row._id.toString(), row.count);
  }
  return map;
}

export async function getGuestCountForDashboard(weddingId: string): Promise<number> {
  await connectDB();
  const Guest = getGuestModel();
  return Guest.countDocuments({ weddingId: new Types.ObjectId(weddingId) });
}

export interface RsvpSummary {
  totalGuests: number;
  pendingInvitations: number;
  attendingInvitations: number;
  notAttendingInvitations: number;
  totalPeopleAttending: number;
}

export async function getRsvpSummary(weddingId: string): Promise<RsvpSummary> {
  await connectDB();
  const Guest = getGuestModel();

  const [row] = await Guest.aggregate<{
    totalGuests: number;
    pendingInvitations: number;
    attendingInvitations: number;
    notAttendingInvitations: number;
    totalPeopleAttending: number;
  }>([
    { $match: { weddingId: new Types.ObjectId(weddingId) } },
    {
      $group: {
        _id: null,
        totalGuests: { $sum: 1 },
        pendingInvitations: {
          $sum: { $cond: [{ $eq: ["$rsvpStatus", "PENDING"] }, 1, 0] },
        },
        attendingInvitations: {
          $sum: { $cond: [{ $eq: ["$rsvpStatus", "ATTENDING"] }, 1, 0] },
        },
        notAttendingInvitations: {
          $sum: { $cond: [{ $eq: ["$rsvpStatus", "NOT_ATTENDING"] }, 1, 0] },
        },
        totalPeopleAttending: {
          $sum: {
            $cond: [
              { $eq: ["$rsvpStatus", "ATTENDING"] },
              { $ifNull: ["$attendingCount", 0] },
              0,
            ],
          },
        },
      },
    },
  ]);

  return {
    totalGuests: row?.totalGuests ?? 0,
    pendingInvitations: row?.pendingInvitations ?? 0,
    attendingInvitations: row?.attendingInvitations ?? 0,
    notAttendingInvitations: row?.notAttendingInvitations ?? 0,
    totalPeopleAttending: row?.totalPeopleAttending ?? 0,
  };
}
