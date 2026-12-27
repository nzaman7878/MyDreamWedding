import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = ["TODO", "IN_PROGRESS", "COMPLETED"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface TaskDocument {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  title: string;
  description: string | null;
  assignedMembershipId: Types.ObjectId | null;
  eventId: Types.ObjectId | null;
  dueDate: Date | null;
  priority: TaskPriority;
  status: TaskStatus;
  completedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const taskSchema = new Schema<TaskDocument>(
  {
    weddingId: { type: Schema.Types.ObjectId, ref: "Wedding", required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000, default: null },
    assignedMembershipId: {
      type: Schema.Types.ObjectId,
      ref: "WeddingMembership",
      default: null,
    },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", default: null },
    dueDate: { type: Date, default: null },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      required: true,
      default: "MEDIUM",
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      required: true,
      default: "TODO",
    },
    completedAt: { type: Date, default: null },
    version: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, collection: "tasks" },
);

taskSchema.index({ weddingId: 1, status: 1 });
taskSchema.index({ weddingId: 1, dueDate: 1 });
taskSchema.index({ weddingId: 1, assignedMembershipId: 1, status: 1 });
taskSchema.index({ weddingId: 1, eventId: 1 });
taskSchema.index({ weddingId: 1, createdAt: -1, _id: -1 });

export function getTaskModel(): Model<TaskDocument> {
  return (
    (mongoose.models.Task as Model<TaskDocument> | undefined) ??
    mongoose.model<TaskDocument>("Task", taskSchema, "tasks")
  );
}
