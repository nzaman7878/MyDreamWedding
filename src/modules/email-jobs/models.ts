import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export const EMAIL_JOB_TYPES = ["GUEST_INVITATION", "RSVP_REMINDER"] as const;
export type EmailJobType = (typeof EMAIL_JOB_TYPES)[number];

export const EMAIL_JOB_STATUSES = [
  "PENDING",
  "PROCESSING",
  "SENT",
  "FAILED",
  "CANCELLED",
] as const;
export type EmailJobStatus = (typeof EMAIL_JOB_STATUSES)[number];

export interface EmailJobDocument {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  type: EmailJobType;
  guestId: Types.ObjectId;
  recipientEmail: string;
  status: EmailJobStatus;
  batchId: string;
  idempotencyKey: string;
  attempts: number;
  nextAttemptAt: Date;
  lockedAt: Date | null;
  lockId: string | null;
  sentAt: Date | null;
  providerMessageId: string | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const emailJobSchema = new Schema<EmailJobDocument>(
  {
    weddingId: { type: Schema.Types.ObjectId, ref: "Wedding", required: true },
    type: { type: String, enum: EMAIL_JOB_TYPES, required: true },
    guestId: { type: Schema.Types.ObjectId, ref: "Guest", required: true },
    recipientEmail: { type: String, required: true, trim: true, maxlength: 254 },
    status: {
      type: String,
      enum: EMAIL_JOB_STATUSES,
      required: true,
      default: "PENDING",
    },
    batchId: { type: String, required: true, trim: true, maxlength: 120 },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 200 },
    attempts: { type: Number, required: true, default: 0, min: 0 },
    nextAttemptAt: { type: Date, required: true },
    lockedAt: { type: Date, default: null },
    lockId: { type: String, default: null },
    sentAt: { type: Date, default: null },
    providerMessageId: { type: String, default: null },
    lastError: { type: String, default: null, maxlength: 500 },
  },
  { timestamps: true, collection: "email_jobs" },
);

// Unique idempotency prevents duplicate enqueues on retries/double-clicks.
emailJobSchema.index({ idempotencyKey: 1 }, { unique: true });
emailJobSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
emailJobSchema.index({ weddingId: 1, batchId: 1, status: 1 });
emailJobSchema.index({ weddingId: 1, status: 1 });
emailJobSchema.index({ batchId: 1 });
emailJobSchema.index({ guestId: 1 });

export function getEmailJobModel(): Model<EmailJobDocument> {
  return (
    (mongoose.models.EmailJob as Model<EmailJobDocument> | undefined) ??
    mongoose.model<EmailJobDocument>("EmailJob", emailJobSchema, "email_jobs")
  );
}
