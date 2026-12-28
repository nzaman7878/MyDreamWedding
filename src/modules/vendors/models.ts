import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export const VENDOR_CATEGORIES = [
  "VENUE",
  "CATERER",
  "PHOTOGRAPHER",
  "VIDEOGRAPHER",
  "DECORATOR",
  "MAKEUP_ARTIST",
  "MEHENDI_ARTIST",
  "DJ_ENTERTAINMENT",
  "PANDIT_OFFICIANT",
  "INVITATIONS",
  "ATTIRE_JEWELLERY",
  "TRANSPORTATION",
  "CHOREOGRAPHER",
  "WEDDING_PLANNER",
  "OTHER",
] as const;
export type VendorCategory = (typeof VENDOR_CATEGORIES)[number];

export const VENDOR_SOURCES = ["MANUAL", "GOOGLE_PLACES", "OPENSTREETMAP"] as const;
export type VendorSource = (typeof VENDOR_SOURCES)[number];

export interface VendorDocument {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  name: string;
  category: VendorCategory;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  website: string | null;
  totalAgreedCostPaise: number | null;
  eventIds: Types.ObjectId[];
  notes: string | null;
  source: VendorSource;
  googlePlaceId: string | null;
  externalPlaceId: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const vendorSchema = new Schema<VendorDocument>(
  {
    weddingId: { type: Schema.Types.ObjectId, ref: "Wedding", required: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    category: { type: String, enum: VENDOR_CATEGORIES, required: true },
    contactPerson: { type: String, trim: true, maxlength: 120, default: null },
    phone: { type: String, trim: true, maxlength: 40, default: null },
    email: { type: String, trim: true, maxlength: 254, default: null },
    address: { type: String, trim: true, maxlength: 300, default: null },
    website: { type: String, trim: true, maxlength: 500, default: null },
    totalAgreedCostPaise: { type: Number, default: null, min: 0 },
    eventIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "Event" }],
      default: [],
    },
    notes: { type: String, trim: true, maxlength: 2000, default: null },
    source: { type: String, enum: VENDOR_SOURCES, required: true, default: "MANUAL" },
    googlePlaceId: { type: String, trim: true, maxlength: 200, default: null },
    externalPlaceId: { type: String, trim: true, maxlength: 120, default: null },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "vendors" },
);

vendorSchema.index({ weddingId: 1, category: 1 });
vendorSchema.index({ weddingId: 1, archivedAt: 1 });
vendorSchema.index({ weddingId: 1, name: 1, _id: 1 });
vendorSchema.index(
  { weddingId: 1, googlePlaceId: 1 },
  {
    unique: true,
    partialFilterExpression: { googlePlaceId: { $type: "string" } },
  },
);
vendorSchema.index(
  { weddingId: 1, externalPlaceId: 1 },
  {
    unique: true,
    partialFilterExpression: { externalPlaceId: { $type: "string" } },
  },
);

export function getVendorModel(): Model<VendorDocument> {
  return (
    (mongoose.models.Vendor as Model<VendorDocument> | undefined) ??
    mongoose.model<VendorDocument>("Vendor", vendorSchema, "vendors")
  );
}
