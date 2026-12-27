import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export const RSVP_STATUSES = ["PENDING", "ATTENDING", "NOT_ATTENDING"] as const;
export type RsvpStatus = (typeof RSVP_STATUSES)[number];

export interface GuestDocument {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  name: string;
  email: string | null;
  emailNormalized: string | null;
  phone: string | null;
  maxGuests: number;
  invitedEventIds: Types.ObjectId[];
  notes: string | null;
  invitationToken: string;
  invitationSentAt: Date | null;
  lastReminderSentAt: Date | null;
  reminderCount: number;
  rsvpStatus: RsvpStatus;
  attendingCount: number | null;
  rsvpUpdatedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const guestSchema = new Schema<GuestDocument>(
  {
    weddingId: { type: Schema.Types.ObjectId, ref: "Wedding", required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, trim: true, maxlength: 254, default: null },
    emailNormalized: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: null,
      select: false,
    },
    phone: { type: String, trim: true, maxlength: 40, default: null },
    maxGuests: { type: Number, required: true, min: 1, max: 10000, default: 1 },
    invitedEventIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "Event" }],
      default: [],
    },
    notes: { type: String, trim: true, maxlength: 2000, default: null },
    // Stable high-entropy secret for invitation URL retrieval; excluded from all default reads & CRUD responses.
    invitationToken: { type: String, required: true, select: false },
    invitationSentAt: { type: Date, default: null },
    lastReminderSentAt: { type: Date, default: null },
    reminderCount: { type: Number, required: true, default: 0, min: 0 },
    rsvpStatus: {
      type: String,
      enum: RSVP_STATUSES,
      required: true,
      default: "PENDING",
    },
    attendingCount: { type: Number, default: null, min: 0, max: 10000 },
    rsvpUpdatedAt: { type: Date, default: null },
    version: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, collection: "guests" },
);

guestSchema.index({ invitationToken: 1 }, { unique: true });
guestSchema.index({ weddingId: 1, rsvpStatus: 1 });
guestSchema.index({ weddingId: 1, name: 1, _id: 1 });
guestSchema.index({ weddingId: 1, emailNormalized: 1 });
guestSchema.index({ weddingId: 1, invitedEventIds: 1 });

export function getGuestModel(): Model<GuestDocument> {
  return (
    (mongoose.models.Guest as Model<GuestDocument> | undefined) ??
    mongoose.model<GuestDocument>("Guest", guestSchema, "guests")
  );
}
