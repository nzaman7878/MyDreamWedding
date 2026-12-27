import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export const EVENT_TYPES = [
  "ROKA",
  "ENGAGEMENT",
  "MEHENDI",
  "HALDI",
  "SANGEET",
  "COCKTAIL",
  "WEDDING",
  "RECEPTION",
  "CUSTOM",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export interface EventDocument {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  name: string;
  type: EventType | null;
  startsAt: Date;
  endsAt: Date | null;
  venueName: string | null;
  address: string | null;
  description: string | null;
  dressCode: string | null;
  coverImageObjectKey: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const eventSchema = new Schema<EventDocument>(
  {
    weddingId: { type: Schema.Types.ObjectId, ref: "Wedding", required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    type: { type: String, enum: EVENT_TYPES, default: null },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, default: null },
    venueName: { type: String, trim: true, maxlength: 200, default: null },
    address: { type: String, trim: true, maxlength: 300, default: null },
    description: { type: String, trim: true, maxlength: 1000, default: null },
    dressCode: { type: String, trim: true, maxlength: 160, default: null },
    coverImageObjectKey: { type: String, default: null },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "events" },
);

eventSchema.index({ weddingId: 1, startsAt: 1 });
eventSchema.index({ weddingId: 1, archivedAt: 1 });

export function getEventModel(): Model<EventDocument> {
  return (
    (mongoose.models.Event as Model<EventDocument> | undefined) ??
    mongoose.model<EventDocument>("Event", eventSchema, "events")
  );
}
