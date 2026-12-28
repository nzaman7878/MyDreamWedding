import "server-only";
import { Types } from "mongoose";
import { getEventModel } from "@/modules/events/models";
import { getWeddingModel } from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import { conflictError, notFoundError, validationError } from "@/server/http/errors";
import { buildPagePagination, getPageSkip } from "@/server/http/pagination";
import { type PagePagination } from "@/server/http/response";
import {
  type DiscoveredVendorPlace,
  lookupOsmVendorById,
  searchOsmVendors,
} from "@/server/places/osm";
import {
  type VendorCategory,
  type VendorDocument,
  type VendorSource,
  getVendorModel,
} from "./models";
import {
  type CreateVendorInput,
  type DiscoverVendorsQuery,
  type ListVendorsQuery,
  type SaveDiscoveredVendorInput,
  type UpdateVendorInput,
} from "./schemas";

export interface VendorEventSummary {
  id: string;
  name: string;
  archivedAt: string | null;
}

export interface VendorSummary {
  id: string;
  name: string;
  category: VendorCategory;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  website: string | null;
  totalAgreedCostPaise: number | null;
  eventIds: string[];
  events: VendorEventSummary[];
  notes: string | null;
  source: VendorSource;
  googlePlaceId: string | null;
  externalPlaceId: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
    throw validationError("Invalid events selected", {
      eventIds: "Select only active events from this wedding",
    });
  }
  return objectIds;
}

async function hydrateVendors(
  weddingObjectId: Types.ObjectId,
  docs: VendorDocument[],
): Promise<VendorSummary[]> {
  if (docs.length === 0) return [];

  const uniqueEventIds = Array.from(
    new Set(docs.flatMap((doc) => doc.eventIds.map((id) => id.toString()))),
  ).map((id) => new Types.ObjectId(id));

  const Event = getEventModel();
  const eventDocs =
    uniqueEventIds.length > 0
      ? await Event.find({ _id: { $in: uniqueEventIds }, weddingId: weddingObjectId })
          .select("_id name archivedAt startsAt")
          .sort({ startsAt: 1, _id: 1 })
          .lean()
      : [];

  const eventMap = new Map(eventDocs.map((ev) => [ev._id.toString(), ev]));

  return docs.map((doc) => {
    const eventIds = doc.eventIds.map((id) => id.toString());
    const events: VendorEventSummary[] = eventIds
      .map((id) => eventMap.get(id))
      .filter((ev): ev is NonNullable<typeof ev> => ev !== undefined)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .map((ev) => ({
        id: ev._id.toString(),
        name: ev.name,
        archivedAt: ev.archivedAt ? ev.archivedAt.toISOString() : null,
      }));

    return {
      id: doc._id.toString(),
      name: doc.name,
      category: doc.category,
      contactPerson: doc.contactPerson,
      phone: doc.phone,
      email: doc.email,
      address: doc.address,
      website: doc.website,
      totalAgreedCostPaise: doc.totalAgreedCostPaise,
      eventIds,
      events,
      notes: doc.notes,
      source: doc.source,
      googlePlaceId: doc.googlePlaceId,
      externalPlaceId: doc.externalPlaceId ?? null,
      archivedAt: doc.archivedAt ? doc.archivedAt.toISOString() : null,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  });
}

export async function listVendors(
  weddingId: string,
  query: ListVendorsQuery,
): Promise<{ data: VendorSummary[]; pagination: PagePagination }> {
  await connectDB();
  const Vendor = getVendorModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const filter: Record<string, unknown> = { weddingId: weddingObjectId };
  if (!query.includeArchived) {
    filter.archivedAt = null;
  }
  if (query.category) {
    filter.category = query.category;
  }
  if (query.search && query.search.length > 0) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { name: pattern },
      { contactPerson: pattern },
      { email: pattern },
      { phone: pattern },
    ];
  }

  const skip = getPageSkip(query.page, query.limit);
  const [total, docs] = await Promise.all([
    Vendor.countDocuments(filter),
    Vendor.find(filter)
      .sort({ name: 1, _id: 1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
  ]);

  const data = await hydrateVendors(weddingObjectId, docs);
  return {
    data,
    pagination: buildPagePagination(query.page, query.limit, total),
  };
}

export async function createVendor(
  weddingId: string,
  input: CreateVendorInput,
): Promise<VendorSummary> {
  await connectDB();
  const Vendor = getVendorModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const eventObjectIds = await assertActiveEventIds(weddingObjectId, input.eventIds);

  const created = await Vendor.create({
    weddingId: weddingObjectId,
    name: input.name,
    category: input.category,
    contactPerson: input.contactPerson ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    address: input.address ?? null,
    website: input.website ?? null,
    totalAgreedCostPaise: input.totalAgreedCostPaise ?? null,
    eventIds: eventObjectIds,
    notes: input.notes ?? null,
    source: "MANUAL",
    googlePlaceId: null,
    externalPlaceId: null,
    archivedAt: null,
  });

  const [hydrated] = await hydrateVendors(weddingObjectId, [created]);
  return hydrated!;
}

export async function getVendorById(weddingId: string, vendorId: string): Promise<VendorSummary> {
  await connectDB();
  const Vendor = getVendorModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const doc = await Vendor.findOne({
    _id: new Types.ObjectId(vendorId),
    weddingId: weddingObjectId,
  }).lean();
  if (!doc) {
    throw notFoundError("Vendor was not found.");
  }

  const [hydrated] = await hydrateVendors(weddingObjectId, [doc]);
  return hydrated!;
}

export async function updateVendor(
  weddingId: string,
  vendorId: string,
  input: UpdateVendorInput,
): Promise<VendorSummary> {
  await connectDB();
  const Vendor = getVendorModel();
  const weddingObjectId = new Types.ObjectId(weddingId);
  const vendorObjectId = new Types.ObjectId(vendorId);

  const current = await Vendor.findOne({
    _id: vendorObjectId,
    weddingId: weddingObjectId,
  }).lean();
  if (!current) {
    throw notFoundError("Vendor was not found.");
  }
  if (current.archivedAt !== null) {
    throw conflictError("Archived vendors are read-only and cannot be edited.");
  }
  if (
    input.expectedUpdatedAt &&
    new Date(input.expectedUpdatedAt).getTime() !== current.updatedAt.getTime()
  ) {
    throw conflictError("This vendor was updated by someone else. Reload and try again.");
  }

  const updateFields: Record<string, unknown> = {};
  if (input.name !== undefined) updateFields.name = input.name;
  if (input.category !== undefined) updateFields.category = input.category;
  if (input.contactPerson !== undefined) updateFields.contactPerson = input.contactPerson;
  if (input.phone !== undefined) updateFields.phone = input.phone;
  if (input.email !== undefined) updateFields.email = input.email;
  if (input.address !== undefined) updateFields.address = input.address;
  if (input.website !== undefined) updateFields.website = input.website;
  if (input.totalAgreedCostPaise !== undefined) {
    updateFields.totalAgreedCostPaise = input.totalAgreedCostPaise;
  }
  if (input.notes !== undefined) updateFields.notes = input.notes;

  if (input.eventIds !== undefined) {
    const existingSet = new Set(current.eventIds.map((id) => id.toString()));
    const newlyAddedIds = input.eventIds.filter((id) => !existingSet.has(id));
    await assertActiveEventIds(weddingObjectId, newlyAddedIds);
    updateFields.eventIds = input.eventIds.map((id) => new Types.ObjectId(id));
  }

  const updated = await Vendor.findOneAndUpdate(
    {
      _id: vendorObjectId,
      weddingId: weddingObjectId,
      archivedAt: null,
      updatedAt: current.updatedAt,
    },
    { $set: updateFields },
    { returnDocument: "after", runValidators: true },
  ).lean();

  if (!updated) {
    throw conflictError("This vendor was updated concurrently. Reload and try again.");
  }

  const [hydrated] = await hydrateVendors(weddingObjectId, [updated]);
  return hydrated!;
}

export async function archiveVendor(
  weddingId: string,
  vendorId: string,
  now = new Date(),
): Promise<void> {
  await connectDB();
  const Vendor = getVendorModel();

  const updated = await Vendor.findOneAndUpdate(
    {
      _id: new Types.ObjectId(vendorId),
      weddingId: new Types.ObjectId(weddingId),
      archivedAt: null,
    },
    { $set: { archivedAt: now } },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw notFoundError("Active vendor was not found.");
  }
}

export async function getVendorCountForDashboard(weddingId: string): Promise<number> {
  await connectDB();
  const Vendor = getVendorModel();
  return Vendor.countDocuments({
    weddingId: new Types.ObjectId(weddingId),
    archivedAt: null,
  });
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

export async function discoverVendorsForWedding(
  weddingId: string,
  query: DiscoverVendorsQuery,
): Promise<{
  results: Array<DiscoveredVendorPlace & { alreadySaved: boolean }>;
  locationUsed: string | null;
}> {
  await connectDB();
  const Wedding = getWeddingModel();
  const Vendor = getVendorModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  let locationLabel = query.location?.trim() || null;
  if (!locationLabel) {
    const wedding = await Wedding.findOne({ _id: weddingObjectId, deletedAt: null })
      .select("location.city location.state location.country")
      .lean();
    const parts = [
      wedding?.location?.city,
      wedding?.location?.state,
      wedding?.location?.country,
    ].filter((part): part is string => Boolean(part && part.trim()));
    locationLabel = parts.length > 0 ? parts.join(", ") : null;
  }

  const places = await searchOsmVendors({
    category: query.category,
    query: query.query,
    locationLabel,
    limit: 10,
  });

  if (places.length === 0) {
    return { results: [], locationUsed: locationLabel };
  }

  const existing = await Vendor.find({
    weddingId: weddingObjectId,
    externalPlaceId: { $in: places.map((p) => p.externalPlaceId) },
  })
    .select("externalPlaceId")
    .lean();
  const savedSet = new Set(existing.map((e) => e.externalPlaceId));

  return {
    results: places.map((place) => ({
      ...place,
      alreadySaved: savedSet.has(place.externalPlaceId),
    })),
    locationUsed: locationLabel,
  };
}

export async function saveDiscoveredVendor(
  weddingId: string,
  input: SaveDiscoveredVendorInput,
): Promise<VendorSummary> {
  await connectDB();
  const Vendor = getVendorModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  // Check duplicate before hitting external lookup
  const existing = await Vendor.exists({
    weddingId: weddingObjectId,
    externalPlaceId: input.externalPlaceId,
  });
  if (existing) {
    throw conflictError("This vendor is already saved in your directory.");
  }

  const place = await lookupOsmVendorById(input.externalPlaceId);
  if (!place) {
    throw notFoundError("Vendor place could not be found on OpenStreetMap.");
  }

  try {
    const created = await Vendor.create({
      weddingId: weddingObjectId,
      name: place.name,
      category: input.category,
      contactPerson: null,
      phone: place.phone,
      email: place.email,
      address: place.address,
      website: place.website,
      totalAgreedCostPaise: null,
      eventIds: [],
      notes: null,
      source: "OPENSTREETMAP",
      googlePlaceId: null,
      externalPlaceId: place.externalPlaceId,
      archivedAt: null,
    });

    const [hydrated] = await hydrateVendors(weddingObjectId, [created]);
    return hydrated!;
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw conflictError("This vendor is already saved in your directory.");
    }
    throw error;
  }
}
