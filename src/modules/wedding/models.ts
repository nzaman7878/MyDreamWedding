import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export const WEDDING_THEMES = ["CLASSIC", "MINIMAL", "MODERN"] as const;
export type WeddingTheme = (typeof WEDDING_THEMES)[number];

export const MEMBERSHIP_ROLES = ["ADMIN", "MANAGER"] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export interface WeddingLocation {
  formattedAddress: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  googlePlaceId: string | null;
}

export interface WeddingWebsite {
  slug: string;
  theme: WeddingTheme;
  isPublished: boolean;
  welcomeMessage: string | null;
}

export interface WeddingGallery {
  tokenHash: string;
  tokenSeed: string | null;
  isEnabled: boolean;
  guestUploadsEnabled: boolean;
}

export interface WeddingLivestream {
  youtubeUrl: string | null;
  isEnabled: boolean;
}

export interface WeddingDocument {
  _id: Types.ObjectId;
  brideName: string;
  groomName: string;
  title: string | null;
  description: string | null;
  weddingDate: string;
  timeZone: string;
  coverImageObjectKey: string | null;
  location: WeddingLocation;
  website: WeddingWebsite;
  gallery: WeddingGallery;
  livestream: WeddingLivestream;
  createdByUserId: Types.ObjectId;
  membershipVersion: number;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const weddingSchema = new Schema<WeddingDocument>(
  {
    brideName: { type: String, required: true, trim: true, maxlength: 100 },
    groomName: { type: String, required: true, trim: true, maxlength: 100 },
    title: { type: String, trim: true, maxlength: 160, default: null },
    description: { type: String, trim: true, maxlength: 1000, default: null },
    weddingDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    timeZone: { type: String, required: true, default: "Asia/Kolkata", maxlength: 64 },
    coverImageObjectKey: { type: String, default: null },
    location: {
      formattedAddress: { type: String, trim: true, maxlength: 300, default: null },
      city: { type: String, trim: true, maxlength: 100, default: null },
      state: { type: String, trim: true, maxlength: 100, default: null },
      country: { type: String, trim: true, maxlength: 100, default: null },
      latitude: { type: Number, min: -90, max: 90, default: null },
      longitude: { type: Number, min: -180, max: 180, default: null },
      googlePlaceId: { type: String, trim: true, maxlength: 200, default: null },
    },
    website: {
      slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
      theme: { type: String, enum: WEDDING_THEMES, required: true, default: "CLASSIC" },
      isPublished: { type: Boolean, required: true, default: false },
      welcomeMessage: { type: String, trim: true, maxlength: 1000, default: null },
    },
    gallery: {
      tokenHash: { type: String, required: true, select: false },
      tokenSeed: { type: String, default: null, select: false },
      isEnabled: { type: Boolean, required: true, default: false },
      guestUploadsEnabled: { type: Boolean, required: true, default: false },
    },
    livestream: {
      youtubeUrl: { type: String, trim: true, maxlength: 500, default: null },
      isEnabled: { type: Boolean, required: true, default: false },
    },
    createdByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    membershipVersion: { type: Number, required: true, default: 0, select: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "weddings" },
);

weddingSchema.index({ "website.slug": 1 }, { unique: true });
weddingSchema.index({ "gallery.tokenHash": 1 }, { unique: true });
weddingSchema.index({ createdAt: 1 });

export interface WeddingMembershipDocument {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  weddingId: Types.ObjectId;
  role: MembershipRole;
  joinedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const weddingMembershipSchema = new Schema<WeddingMembershipDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    weddingId: { type: Schema.Types.ObjectId, ref: "Wedding", required: true },
    role: { type: String, enum: MEMBERSHIP_ROLES, required: true },
    joinedAt: { type: Date, required: true },
  },
  { timestamps: true, collection: "wedding_memberships" },
);

// Enforces V1 product rule: one authenticated user belongs to at most one wedding.
weddingMembershipSchema.index({ userId: 1 }, { unique: true });
weddingMembershipSchema.index({ weddingId: 1, userId: 1 }, { unique: true });
weddingMembershipSchema.index({ weddingId: 1, role: 1 });

export function getWeddingModel(): Model<WeddingDocument> {
  return (
    (mongoose.models.Wedding as Model<WeddingDocument> | undefined) ??
    mongoose.model<WeddingDocument>("Wedding", weddingSchema, "weddings")
  );
}

export function getWeddingMembershipModel(): Model<WeddingMembershipDocument> {
  return (
    (mongoose.models.WeddingMembership as Model<WeddingMembershipDocument> | undefined) ??
    mongoose.model<WeddingMembershipDocument>(
      "WeddingMembership",
      weddingMembershipSchema,
      "wedding_memberships",
    )
  );
}
