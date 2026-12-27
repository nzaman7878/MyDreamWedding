import "server-only";
import { Types } from "mongoose";
import { getUserModel } from "@/modules/auth/models";
import { getEventModel } from "@/modules/events/models";
import {
  type MembershipRole,
  getWeddingMembershipModel,
} from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import { conflictError, notFoundError, validationError } from "@/server/http/errors";
import { buildPagePagination, getPageSkip } from "@/server/http/pagination";
import { type PagePagination } from "@/server/http/response";
import { type TaskDocument, type TaskPriority, type TaskStatus, getTaskModel } from "./models";
import { type CreateTaskInput, type ListTasksQuery, type UpdateTaskInput } from "./schemas";

export interface TaskAssigneeSummary {
  membershipId: string;
  name: string;
  role: MembershipRole | null;
  isFormerMember: boolean;
}

export interface TaskEventSummary {
  id: string;
  name: string;
  archivedAt: string | null;
}

export interface TaskSummary {
  id: string;
  title: string;
  description: string | null;
  assignedMembershipId: string | null;
  assignee: TaskAssigneeSummary | null;
  eventId: string | null;
  event: TaskEventSummary | null;
  dueDate: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  completedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

async function hydrateTasks(
  weddingId: Types.ObjectId,
  docs: TaskDocument[],
): Promise<TaskSummary[]> {
  if (docs.length === 0) return [];

  const membershipIds = Array.from(
    new Set(
      docs
        .map((doc) => doc.assignedMembershipId?.toString())
        .filter((id): id is string => Boolean(id)),
    ),
  ).map((id) => new Types.ObjectId(id));

  const eventIds = Array.from(
    new Set(
      docs.map((doc) => doc.eventId?.toString()).filter((id): id is string => Boolean(id)),
    ),
  ).map((id) => new Types.ObjectId(id));

  const Membership = getWeddingMembershipModel();
  const User = getUserModel();
  const Event = getEventModel();

  const [memberships, events] = await Promise.all([
    membershipIds.length > 0
      ? Membership.find({ _id: { $in: membershipIds }, weddingId })
          .select("_id userId role")
          .lean()
      : Promise.resolve([]),
    eventIds.length > 0
      ? Event.find({ _id: { $in: eventIds }, weddingId })
          .select("_id name archivedAt")
          .lean()
      : Promise.resolve([]),
  ]);

  const userIds = memberships.map((m) => m.userId);
  const users =
    userIds.length > 0
      ? await User.find({ _id: { $in: userIds } })
          .select("_id name")
          .lean()
      : [];

  const userById = new Map(users.map((u) => [u._id.toString(), u]));
  const membershipById = new Map(memberships.map((m) => [m._id.toString(), m]));
  const eventById = new Map(events.map((e) => [e._id.toString(), e]));

  return docs.map((doc) => {
    const rawMembershipId = doc.assignedMembershipId?.toString() ?? null;
    let assignee: TaskAssigneeSummary | null = null;
    if (rawMembershipId) {
      const membership = membershipById.get(rawMembershipId);
      const user = membership ? userById.get(membership.userId.toString()) : undefined;
      if (membership && user) {
        assignee = {
          membershipId: rawMembershipId,
          name: user.name,
          role: membership.role,
          isFormerMember: false,
        };
      } else {
        assignee = {
          membershipId: rawMembershipId,
          name: "Former member",
          role: null,
          isFormerMember: true,
        };
      }
    }

    const rawEventId = doc.eventId?.toString() ?? null;
    const eventDoc = rawEventId ? eventById.get(rawEventId) : undefined;
    const event: TaskEventSummary | null = eventDoc
      ? {
          id: eventDoc._id.toString(),
          name: eventDoc.name,
          archivedAt: eventDoc.archivedAt ? eventDoc.archivedAt.toISOString() : null,
        }
      : null;

    return {
      id: doc._id.toString(),
      title: doc.title,
      description: doc.description,
      assignedMembershipId: rawMembershipId,
      assignee,
      eventId: rawEventId,
      event,
      dueDate: doc.dueDate ? doc.dueDate.toISOString() : null,
      priority: doc.priority,
      status: doc.status,
      completedAt: doc.completedAt ? doc.completedAt.toISOString() : null,
      version: doc.version,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  });
}

async function assertValidAssignee(
  weddingObjectId: Types.ObjectId,
  membershipId: string,
): Promise<Types.ObjectId> {
  const Membership = getWeddingMembershipModel();
  const membershipObjectId = new Types.ObjectId(membershipId);
  const exists = await Membership.exists({
    _id: membershipObjectId,
    weddingId: weddingObjectId,
  });
  if (!exists) {
    throw validationError("Invalid task assignee", {
      assignedMembershipId: "Select a current member of this wedding",
    });
  }
  return membershipObjectId;
}

async function assertValidActiveEvent(
  weddingObjectId: Types.ObjectId,
  eventId: string,
): Promise<Types.ObjectId> {
  const Event = getEventModel();
  const eventObjectId = new Types.ObjectId(eventId);
  const exists = await Event.exists({
    _id: eventObjectId,
    weddingId: weddingObjectId,
    archivedAt: null,
  });
  if (!exists) {
    throw validationError("Invalid related event", {
      eventId: "Select an active event from this wedding",
    });
  }
  return eventObjectId;
}

export async function listTasks(
  weddingId: string,
  callerMembershipId: string,
  query: ListTasksQuery,
): Promise<{ data: TaskSummary[]; pagination: PagePagination }> {
  await connectDB();
  const Task = getTaskModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const filter: Record<string, unknown> = { weddingId: weddingObjectId };
  if (query.status) filter.status = query.status;
  if (query.priority) filter.priority = query.priority;

  if (query.eventId === "none") {
    filter.eventId = null;
  } else if (query.eventId) {
    filter.eventId = new Types.ObjectId(query.eventId);
  }

  if (query.mine && query.assignedMembershipId === "none") {
    return { data: [], pagination: buildPagePagination(query.page, query.limit, 0) };
  }
  if (query.mine && query.assignedMembershipId && query.assignedMembershipId !== callerMembershipId) {
    return { data: [], pagination: buildPagePagination(query.page, query.limit, 0) };
  }
  if (query.mine) {
    filter.assignedMembershipId = new Types.ObjectId(callerMembershipId);
  } else if (query.assignedMembershipId === "none") {
    filter.assignedMembershipId = null;
  } else if (query.assignedMembershipId) {
    filter.assignedMembershipId = new Types.ObjectId(query.assignedMembershipId);
  }

  const skip = getPageSkip(query.page, query.limit);
  const [total, docs] = await Promise.all([
    Task.countDocuments(filter),
    Task.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
  ]);

  const data = await hydrateTasks(weddingObjectId, docs);
  return {
    data,
    pagination: buildPagePagination(query.page, query.limit, total),
  };
}

export async function createTask(
  weddingId: string,
  input: CreateTaskInput,
  now = new Date(),
): Promise<TaskSummary> {
  await connectDB();
  const Task = getTaskModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const assignedMembershipId = input.assignedMembershipId
    ? await assertValidAssignee(weddingObjectId, input.assignedMembershipId)
    : null;
  const eventId = input.eventId
    ? await assertValidActiveEvent(weddingObjectId, input.eventId)
    : null;

  const created = await Task.create({
    weddingId: weddingObjectId,
    title: input.title,
    description: input.description ?? null,
    assignedMembershipId,
    eventId,
    dueDate: input.dueDate ? new Date(input.dueDate) : null,
    priority: input.priority,
    status: input.status,
    completedAt: input.status === "COMPLETED" ? now : null,
    version: 0,
  });

  const [hydrated] = await hydrateTasks(weddingObjectId, [created]);
  return hydrated!;
}

export async function getTaskById(weddingId: string, taskId: string): Promise<TaskSummary> {
  await connectDB();
  const Task = getTaskModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const doc = await Task.findOne({
    _id: new Types.ObjectId(taskId),
    weddingId: weddingObjectId,
  }).lean();
  if (!doc) {
    throw notFoundError("Task was not found.");
  }

  const [hydrated] = await hydrateTasks(weddingObjectId, [doc]);
  return hydrated!;
}

export async function updateTask(
  weddingId: string,
  taskId: string,
  input: UpdateTaskInput,
  now = new Date(),
): Promise<TaskSummary> {
  await connectDB();
  const Task = getTaskModel();
  const weddingObjectId = new Types.ObjectId(weddingId);
  const taskObjectId = new Types.ObjectId(taskId);

  const current = await Task.findOne({
    _id: taskObjectId,
    weddingId: weddingObjectId,
  }).lean();
  if (!current) {
    throw notFoundError("Task was not found.");
  }

  if (input.expectedVersion !== undefined && input.expectedVersion !== current.version) {
    throw conflictError("This task was updated by someone else. Reload and try again.");
  }

  const updateFields: Record<string, unknown> = {};
  if (input.title !== undefined) updateFields.title = input.title;
  if (input.description !== undefined) updateFields.description = input.description;
  if (input.priority !== undefined) updateFields.priority = input.priority;
  if (input.dueDate !== undefined) {
    updateFields.dueDate = input.dueDate === null ? null : new Date(input.dueDate);
  }

  // Validate new references strictly; retain existing removed-member / archived-event links when unchanged.
  if (input.assignedMembershipId !== undefined) {
    if (input.assignedMembershipId === null) {
      updateFields.assignedMembershipId = null;
    } else if (input.assignedMembershipId !== current.assignedMembershipId?.toString()) {
      updateFields.assignedMembershipId = await assertValidAssignee(
        weddingObjectId,
        input.assignedMembershipId,
      );
    }
  }

  if (input.eventId !== undefined) {
    if (input.eventId === null) {
      updateFields.eventId = null;
    } else if (input.eventId !== current.eventId?.toString()) {
      updateFields.eventId = await assertValidActiveEvent(weddingObjectId, input.eventId);
    }
  }

  if (input.status !== undefined) {
    updateFields.status = input.status;
    if (input.status === "COMPLETED" && current.status !== "COMPLETED") {
      updateFields.completedAt = now;
    } else if (input.status !== "COMPLETED" && current.status === "COMPLETED") {
      updateFields.completedAt = null;
    }
  }

  const updated = await Task.findOneAndUpdate(
    { _id: taskObjectId, weddingId: weddingObjectId, version: current.version },
    { $set: updateFields, $inc: { version: 1 } },
    { returnDocument: "after", runValidators: true },
  ).lean();

  if (!updated) {
    throw conflictError("This task was updated by someone else. Reload and try again.");
  }

  const [hydrated] = await hydrateTasks(weddingObjectId, [updated]);
  return hydrated!;
}

export async function deleteTask(weddingId: string, taskId: string): Promise<void> {
  await connectDB();
  const Task = getTaskModel();

  const deleted = await Task.findOneAndDelete({
    _id: new Types.ObjectId(taskId),
    weddingId: new Types.ObjectId(weddingId),
  }).lean();
  if (!deleted) {
    throw notFoundError("Task was not found.");
  }
}

export async function getTaskStatsForDashboard(
  weddingId: string,
  limit = 5,
): Promise<{
  total: number;
  completed: number;
  upcoming: Array<{
    id: string;
    title: string;
    dueDate: string | null;
    priority: TaskPriority;
    status: TaskStatus;
  }>;
}> {
  await connectDB();
  const Task = getTaskModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const [total, completed, datedUpcoming] = await Promise.all([
    Task.countDocuments({ weddingId: weddingObjectId }),
    Task.countDocuments({ weddingId: weddingObjectId, status: "COMPLETED" }),
    Task.find({
      weddingId: weddingObjectId,
      status: { $ne: "COMPLETED" },
      dueDate: { $ne: null },
    })
      .sort({ dueDate: 1, _id: 1 })
      .limit(limit)
      .select("title dueDate priority status")
      .lean(),
  ]);

  let upcomingDocs = datedUpcoming;
  if (upcomingDocs.length < limit) {
    const undated = await Task.find({
      weddingId: weddingObjectId,
      status: { $ne: "COMPLETED" },
      dueDate: null,
    })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit - upcomingDocs.length)
      .select("title dueDate priority status")
      .lean();
    upcomingDocs = [...upcomingDocs, ...undated];
  }

  return {
    total,
    completed,
    upcoming: upcomingDocs.map((doc) => ({
      id: doc._id.toString(),
      title: doc.title,
      dueDate: doc.dueDate ? doc.dueDate.toISOString() : null,
      priority: doc.priority,
      status: doc.status,
    })),
  };
}
