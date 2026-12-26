import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import { MEMBERSHIP_ROLES, type MembershipRole } from "@/modules/wedding/models";

export const MEMBER_INVITATION_STATUSES = ["PENDING", "ACCEPTED", "REVOKED"] as const;
export type MemberInvitationStatus = (typeof MEMBER_INVITATION_STATUSES)[number];

export interface WeddingMemberInvitationDocument {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  email: string;
  emailNormalized: string;
  role: MembershipRole;
  tokenHash: string;
  status: MemberInvitationStatus;
  invitedByUserId: Types.ObjectId;
  acceptedByUserId: Types.ObjectId | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const weddingMemberInvitationSchema = new Schema<WeddingMemberInvitationDocument>(
  {
    weddingId: { type: Schema.Types.ObjectId, ref: "Wedding", required: true },
    email: { type: String, required: true, trim: true, maxlength: 254 },
    emailNormalized: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    role: { type: String, enum: MEMBERSHIP_ROLES, required: true },
    tokenHash: { type: String, required: true, select: false },
    status: {
      type: String,
      enum: MEMBER_INVITATION_STATUSES,
      required: true,
      default: "PENDING",
    },
    invitedByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    acceptedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    expiresAt: { type: Date, required: true },
    acceptedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "wedding_member_invitations" },
);

weddingMemberInvitationSchema.index({ tokenHash: 1 }, { unique: true });
weddingMemberInvitationSchema.index(
  { weddingId: 1, emailNormalized: 1 },
  { unique: true, partialFilterExpression: { status: "PENDING" } },
);
weddingMemberInvitationSchema.index({ weddingId: 1, status: 1 });
weddingMemberInvitationSchema.index({ emailNormalized: 1 });
weddingMemberInvitationSchema.index({ expiresAt: 1 });

export function getWeddingMemberInvitationModel(): Model<WeddingMemberInvitationDocument> {
  return (
    (mongoose.models.WeddingMemberInvitation as
      | Model<WeddingMemberInvitationDocument>
      | undefined) ??
    mongoose.model<WeddingMemberInvitationDocument>(
      "WeddingMemberInvitation",
      weddingMemberInvitationSchema,
      "wedding_member_invitations",
    )
  );
}
