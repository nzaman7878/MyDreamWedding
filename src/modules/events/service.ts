import "server-only";
import { Types } from "mongoose";
import { getInvitedGuestCountsByEvent } from "@/modules/guests/service";
import { connectDB } from "@/server/db/mongoose";
import { conflictError, notFoundError, validationError } from "@/server/http/errors";
import { type EventDocument, type EventType, getEventModel } from "./models";
import { type CreateEventInput, type ListEventsQuery, type UpdateEventInput } from "./schemas";

export interface EventSummary {
  id: string;
  name: string;
  type: EventType | null;
  startsAt: string;
  endsAt: string | null;
  venueName: string | null;
  address: string | null;
  description: string | null;
  dressCode: string | null;
  invitedGuestCount?: number;
  archivedAt: string | null;
  updatedAt: string;
}

function toEventSummary(doc: EventDocument, invitedGuestCount?: number): EventSummary {
  return {
    id: doc._id.toString(),
    name: doc.name,
    type: doc.type,
    startsAt: doc.startsAt.toISOString(),
    endsAt: doc.endsAt ? doc.endsAt.toISOString() : null,
    venueName: doc.venueName,
    address: doc.address,
    description: doc.description,
    dressCode: doc.dressCode,
    ...(invitedGuestCount !== undefined ? { invitedGuestCount } : {}),
    archivedAt: doc.archivedAt ? doc.archivedAt.toISOString() : null,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function listEvents(
  weddingId: string,
  query: ListEventsQuery = { includeArchived: false },
): Promise<EventSummary[]> {
  await connectDB();
  const Event = getEventModel();

  const filter: Record<string, unknown> = {
    weddingId: new Types.ObjectId(weddingId),
  };
  if (!query.includeArchived) {
    filter.archivedAt = null;
  }
  if (query.from || query.to) {
    const startsAtFilter: Record<string, Date> = {};
    if (query.from) startsAtFilter.$gte = new Date(query.from);
    if (query.to) startsAtFilter.$lte = new Date(query.to);
    filter.startsAt = startsAtFilter;
  }

  const [events, invitedCounts] = await Promise.all([
    Event.find(filter).sort({ startsAt: 1, _id: 1 }).lean(),
    getInvitedGuestCountsByEvent(weddingId),
  ]);
  return events.map((event) => toEventSummary(event, invitedCounts.get(event._id.toString()) ?? 0));
}

export async function createEvent(
  weddingId: string,
  input: CreateEventInput,
): Promise<EventSummary> {
  await connectDB();
  const Event = getEventModel();

  const created = await Event.create({
    weddingId: new Types.ObjectId(weddingId),
    name: input.name,
    type: input.type ?? null,
    startsAt: new Date(input.startsAt),
    endsAt: input.endsAt ? new Date(input.endsAt) : null,
    venueName: input.venueName ?? null,
    address: input.address ?? null,
    description: input.description ?? null,
    dressCode: input.dressCode ?? null,
    coverImageObjectKey: null,
    archivedAt: null,
  });

  return toEventSummary(created);
}

export async function getEventById(weddingId: string, eventId: string): Promise<EventSummary> {
  await connectDB();
  const Event = getEventModel();

  const event = await Event.findOne({
    _id: new Types.ObjectId(eventId),
    weddingId: new Types.ObjectId(weddingId),
  }).lean();
  if (!event) {
    throw notFoundError("Event was not found.");
  }
  return toEventSummary(event);
}

export async function updateEvent(
  weddingId: string,
  eventId: string,
  input: UpdateEventInput,
): Promise<EventSummary> {
  await connectDB();
  const Event = getEventModel();

  const weddingObjectId = new Types.ObjectId(weddingId);
  const eventObjectId = new Types.ObjectId(eventId);

  const current = await Event.findOne({
    _id: eventObjectId,
    weddingId: weddingObjectId,
  }).lean();
  if (!current) {
    throw notFoundError("Event was not found.");
  }
  if (current.archivedAt !== null) {
    throw conflictError("Archived events are read-only and cannot be edited.");
  }

  if (
    input.expectedUpdatedAt &&
    new Date(input.expectedUpdatedAt).getTime() !== current.updatedAt.getTime()
  ) {
    throw conflictError("This event was updated by someone else. Reload and try again.");
  }

  const nextStartsAt = input.startsAt !== undefined ? new Date(input.startsAt) : current.startsAt;
  const nextEndsAt =
    input.endsAt === undefined
      ? current.endsAt
      : input.endsAt === null
        ? null
        : new Date(input.endsAt);

  if (nextEndsAt !== null && nextEndsAt.getTime() <= nextStartsAt.getTime()) {
    throw validationError("Invalid event schedule", {
      endsAt: "End time must be after start time",
    });
  }

  const updateFields: Record<string, unknown> = {};
  if (input.name !== undefined) updateFields.name = input.name;
  if (input.type !== undefined) updateFields.type = input.type;
  if (input.startsAt !== undefined) updateFields.startsAt = nextStartsAt;
  if (input.endsAt !== undefined) updateFields.endsAt = nextEndsAt;
  if (input.venueName !== undefined) updateFields.venueName = input.venueName;
  if (input.address !== undefined) updateFields.address = input.address;
  if (input.description !== undefined) updateFields.description = input.description;
  if (input.dressCode !== undefined) updateFields.dressCode = input.dressCode;

  const updated = await Event.findOneAndUpdate(
    {
      _id: eventObjectId,
      weddingId: weddingObjectId,
      archivedAt: null,
      updatedAt: current.updatedAt,
    },
    { $set: updateFields },
    { returnDocument: "after", runValidators: true },
  ).lean();

  if (!updated) {
    throw conflictError("This event was updated by someone else. Reload and try again.");
  }
  return toEventSummary(updated);
}

export async function archiveEvent(
  weddingId: string,
  eventId: string,
  now = new Date(),
): Promise<void> {
  await connectDB();
  const Event = getEventModel();

  const updated = await Event.findOneAndUpdate(
    {
      _id: new Types.ObjectId(eventId),
      weddingId: new Types.ObjectId(weddingId),
      archivedAt: null,
    },
    { $set: { archivedAt: now } },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw notFoundError("Active event was not found.");
  }
}

export async function getUpcomingEventsForDashboard(
  weddingId: string,
  now = new Date(),
  limit = 5,
): Promise<{
  totalActive: number;
  upcoming: Array<{
    id: string;
    name: string;
    type: EventType | null;
    startsAt: string;
    endsAt: string | null;
    venueName: string | null;
  }>;
}> {
  await connectDB();
  const Event = getEventModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const [totalActive, upcomingDocs] = await Promise.all([
    Event.countDocuments({ weddingId: weddingObjectId, archivedAt: null }),
    Event.find({
      weddingId: weddingObjectId,
      archivedAt: null,
      startsAt: { $gte: now },
    })
      .sort({ startsAt: 1, _id: 1 })
      .limit(limit)
      .select("name type startsAt endsAt venueName")
      .lean(),
  ]);

  return {
    totalActive,
    upcoming: upcomingDocs.map((doc) => ({
      id: doc._id.toString(),
      name: doc.name,
      type: doc.type,
      startsAt: doc.startsAt.toISOString(),
      endsAt: doc.endsAt ? doc.endsAt.toISOString() : null,
      venueName: doc.venueName,
    })),
  };
}
