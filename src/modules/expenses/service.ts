import "server-only";
import { Types } from "mongoose";
import { getEventModel } from "@/modules/events/models";
import { getVendorModel } from "@/modules/vendors/models";
import { connectDB } from "@/server/db/mongoose";
import { conflictError, notFoundError, validationError } from "@/server/http/errors";
import { buildPagePagination, getPageSkip } from "@/server/http/pagination";
import { type PagePagination } from "@/server/http/response";
import {
  type ExpenseCategory,
  type ExpenseDocument,
  getExpenseModel,
} from "./models";
import {
  type CreateExpenseInput,
  type ExpenseSummaryQuery,
  type ListExpensesQuery,
  type UpdateExpenseInput,
} from "./schemas";

export interface ExpenseRefSummary {
  id: string;
  name: string;
  archivedAt: string | null;
}

export interface ExpenseSummary {
  id: string;
  title: string;
  amountPaise: number;
  currency: "INR";
  expenseDate: string;
  category: ExpenseCategory;
  eventId: string | null;
  event: ExpenseRefSummary | null;
  vendorId: string | null;
  vendor: ExpenseRefSummary | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

function dateOnlyToUtcDate(dateOnly: string): Date {
  const [year, month, day] = dateOnly.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!, 0, 0, 0, 0));
}

function dateOnlyEndOfDayUtc(dateOnly: string): Date {
  const [year, month, day] = dateOnly.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!, 23, 59, 59, 999));
}

function utcDateToDateOnly(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function assertActiveEvent(
  weddingObjectId: Types.ObjectId,
  eventId: string | null | undefined,
): Promise<Types.ObjectId | null> {
  if (!eventId) return null;
  const Event = getEventModel();
  const objectId = new Types.ObjectId(eventId);
  const exists = await Event.exists({
    _id: objectId,
    weddingId: weddingObjectId,
    archivedAt: null,
  });
  if (!exists) {
    throw validationError("Invalid event selected", {
      eventId: "Select an active event from this wedding",
    });
  }
  return objectId;
}

async function assertActiveVendor(
  weddingObjectId: Types.ObjectId,
  vendorId: string | null | undefined,
): Promise<Types.ObjectId | null> {
  if (!vendorId) return null;
  const Vendor = getVendorModel();
  const objectId = new Types.ObjectId(vendorId);
  const exists = await Vendor.exists({
    _id: objectId,
    weddingId: weddingObjectId,
    archivedAt: null,
  });
  if (!exists) {
    throw validationError("Invalid vendor selected", {
      vendorId: "Select an active vendor from this wedding",
    });
  }
  return objectId;
}

async function hydrateExpenses(
  weddingObjectId: Types.ObjectId,
  docs: ExpenseDocument[],
): Promise<ExpenseSummary[]> {
  if (docs.length === 0) return [];

  const uniqueEventIds = Array.from(
    new Set(docs.map((d) => d.eventId?.toString()).filter((id): id is string => Boolean(id))),
  ).map((id) => new Types.ObjectId(id));

  const uniqueVendorIds = Array.from(
    new Set(docs.map((d) => d.vendorId?.toString()).filter((id): id is string => Boolean(id))),
  ).map((id) => new Types.ObjectId(id));

  const Event = getEventModel();
  const Vendor = getVendorModel();

  const [eventDocs, vendorDocs] = await Promise.all([
    uniqueEventIds.length > 0
      ? Event.find({ _id: { $in: uniqueEventIds }, weddingId: weddingObjectId })
          .select("_id name archivedAt")
          .lean()
      : Promise.resolve([]),
    uniqueVendorIds.length > 0
      ? Vendor.find({ _id: { $in: uniqueVendorIds }, weddingId: weddingObjectId })
          .select("_id name archivedAt")
          .lean()
      : Promise.resolve([]),
  ]);

  const eventById = new Map(eventDocs.map((e) => [e._id.toString(), e]));
  const vendorById = new Map(vendorDocs.map((v) => [v._id.toString(), v]));

  return docs.map((doc) => {
    const eventId = doc.eventId ? doc.eventId.toString() : null;
    const vendorId = doc.vendorId ? doc.vendorId.toString() : null;
    const ev = eventId ? eventById.get(eventId) : undefined;
    const vn = vendorId ? vendorById.get(vendorId) : undefined;

    return {
      id: doc._id.toString(),
      title: doc.title,
      amountPaise: doc.amountPaise,
      currency: doc.currency,
      expenseDate: utcDateToDateOnly(doc.expenseDate),
      category: doc.category,
      eventId,
      event: ev
        ? {
            id: ev._id.toString(),
            name: ev.name,
            archivedAt: ev.archivedAt ? ev.archivedAt.toISOString() : null,
          }
        : null,
      vendorId,
      vendor: vn
        ? {
            id: vn._id.toString(),
            name: vn.name,
            archivedAt: vn.archivedAt ? vn.archivedAt.toISOString() : null,
          }
        : null,
      notes: doc.notes,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  });
}

function buildExpenseFilter(
  weddingObjectId: Types.ObjectId,
  query: ExpenseSummaryQuery,
): Record<string, unknown> {
  const filter: Record<string, unknown> = { weddingId: weddingObjectId };
  if (query.category) filter.category = query.category;
  if (query.eventId) filter.eventId = new Types.ObjectId(query.eventId);
  if (query.vendorId) filter.vendorId = new Types.ObjectId(query.vendorId);
  if (query.from || query.to) {
    const dateFilter: Record<string, Date> = {};
    if (query.from) dateFilter.$gte = dateOnlyToUtcDate(query.from);
    if (query.to) dateFilter.$lte = dateOnlyEndOfDayUtc(query.to);
    filter.expenseDate = dateFilter;
  }
  return filter;
}

export async function listExpenses(
  weddingId: string,
  query: ListExpensesQuery,
): Promise<{ data: ExpenseSummary[]; pagination: PagePagination }> {
  await connectDB();
  const Expense = getExpenseModel();
  const weddingObjectId = new Types.ObjectId(weddingId);
  const filter = buildExpenseFilter(weddingObjectId, query);

  const skip = getPageSkip(query.page, query.limit);
  const [total, docs] = await Promise.all([
    Expense.countDocuments(filter),
    Expense.find(filter)
      .sort({ expenseDate: -1, _id: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
  ]);

  const data = await hydrateExpenses(weddingObjectId, docs);
  return {
    data,
    pagination: buildPagePagination(query.page, query.limit, total),
  };
}

export async function createExpense(
  weddingId: string,
  membershipId: string,
  input: CreateExpenseInput,
): Promise<ExpenseSummary> {
  await connectDB();
  const Expense = getExpenseModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const [eventObjectId, vendorObjectId] = await Promise.all([
    assertActiveEvent(weddingObjectId, input.eventId),
    assertActiveVendor(weddingObjectId, input.vendorId),
  ]);

  const created = await Expense.create({
    weddingId: weddingObjectId,
    title: input.title,
    amountPaise: input.amountPaise,
    currency: "INR",
    expenseDate: dateOnlyToUtcDate(input.expenseDate),
    category: input.category,
    eventId: eventObjectId,
    vendorId: vendorObjectId,
    notes: input.notes ?? null,
    createdByMembershipId: new Types.ObjectId(membershipId),
  });

  const [hydrated] = await hydrateExpenses(weddingObjectId, [created]);
  return hydrated!;
}

export async function getExpenseById(
  weddingId: string,
  expenseId: string,
): Promise<ExpenseSummary> {
  await connectDB();
  const Expense = getExpenseModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const doc = await Expense.findOne({
    _id: new Types.ObjectId(expenseId),
    weddingId: weddingObjectId,
  }).lean();
  if (!doc) {
    throw notFoundError("Expense was not found.");
  }

  const [hydrated] = await hydrateExpenses(weddingObjectId, [doc]);
  return hydrated!;
}

export async function updateExpense(
  weddingId: string,
  expenseId: string,
  input: UpdateExpenseInput,
): Promise<ExpenseSummary> {
  await connectDB();
  const Expense = getExpenseModel();
  const weddingObjectId = new Types.ObjectId(weddingId);
  const expenseObjectId = new Types.ObjectId(expenseId);

  const current = await Expense.findOne({
    _id: expenseObjectId,
    weddingId: weddingObjectId,
  }).lean();
  if (!current) {
    throw notFoundError("Expense was not found.");
  }
  if (
    input.expectedUpdatedAt &&
    new Date(input.expectedUpdatedAt).getTime() !== current.updatedAt.getTime()
  ) {
    throw conflictError("This expense was updated by someone else. Reload and try again.");
  }

  const updateFields: Record<string, unknown> = {};
  if (input.title !== undefined) updateFields.title = input.title;
  if (input.amountPaise !== undefined) updateFields.amountPaise = input.amountPaise;
  if (input.expenseDate !== undefined) {
    updateFields.expenseDate = dateOnlyToUtcDate(input.expenseDate);
  }
  if (input.category !== undefined) updateFields.category = input.category;
  if (input.notes !== undefined) updateFields.notes = input.notes;

  if (input.eventId !== undefined) {
    const existingEventId = current.eventId ? current.eventId.toString() : null;
    if (input.eventId !== existingEventId) {
      updateFields.eventId = await assertActiveEvent(weddingObjectId, input.eventId);
    }
  }
  if (input.vendorId !== undefined) {
    const existingVendorId = current.vendorId ? current.vendorId.toString() : null;
    if (input.vendorId !== existingVendorId) {
      updateFields.vendorId = await assertActiveVendor(weddingObjectId, input.vendorId);
    }
  }

  const updated = await Expense.findOneAndUpdate(
    {
      _id: expenseObjectId,
      weddingId: weddingObjectId,
      updatedAt: current.updatedAt,
    },
    { $set: updateFields },
    { returnDocument: "after", runValidators: true },
  ).lean();

  if (!updated) {
    throw conflictError("This expense was updated concurrently. Reload and try again.");
  }

  const [hydrated] = await hydrateExpenses(weddingObjectId, [updated]);
  return hydrated!;
}

export async function deleteExpense(weddingId: string, expenseId: string): Promise<void> {
  await connectDB();
  const Expense = getExpenseModel();

  const deleted = await Expense.findOneAndDelete({
    _id: new Types.ObjectId(expenseId),
    weddingId: new Types.ObjectId(weddingId),
  }).lean();
  if (!deleted) {
    throw notFoundError("Expense was not found.");
  }
}

export interface ExpenseCategoryTotal {
  category: ExpenseCategory;
  amountPaise: number;
}

export interface ExpenseSummaryReport {
  totalExpensePaise: number;
  currency: "INR";
  byCategory: ExpenseCategoryTotal[];
}

export async function getExpenseSummary(
  weddingId: string,
  query: ExpenseSummaryQuery = {},
): Promise<ExpenseSummaryReport> {
  await connectDB();
  const Expense = getExpenseModel();
  const filter = buildExpenseFilter(new Types.ObjectId(weddingId), query);

  const rows = await Expense.aggregate<{ _id: ExpenseCategory; amountPaise: number }>([
    { $match: filter },
    { $group: { _id: "$category", amountPaise: { $sum: "$amountPaise" } } },
    { $sort: { amountPaise: -1, _id: 1 } },
  ]);

  const byCategory: ExpenseCategoryTotal[] = rows.map((row) => ({
    category: row._id,
    amountPaise: row.amountPaise,
  }));
  const totalExpensePaise = byCategory.reduce((sum, item) => sum + item.amountPaise, 0);

  return {
    totalExpensePaise,
    currency: "INR",
    byCategory,
  };
}

export async function getTotalExpensePaiseForDashboard(weddingId: string): Promise<number> {
  await connectDB();
  const Expense = getExpenseModel();
  const [row] = await Expense.aggregate<{ totalExpensePaise: number }>([
    { $match: { weddingId: new Types.ObjectId(weddingId) } },
    { $group: { _id: null, totalExpensePaise: { $sum: "$amountPaise" } } },
  ]);
  return row?.totalExpensePaise ?? 0;
}
