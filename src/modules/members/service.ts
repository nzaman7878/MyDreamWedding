import "server-only";
import { Types } from "mongoose";
import { formatWeddingDate } from "@/lib/format";
import { getUserModel } from "@/modules/auth/models";
import { normalizeEmail } from "@/modules/auth/schemas";
import { type WorkspaceContext } from "@/modules/wedding/access";
import {
  type MembershipRole,
  getWeddingMembershipModel,
  getWeddingModel,
} from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import { sendEmail } from "@/server/email/resend";
import { buildMemberInvitationEmail } from "@/server/email/templates";
import { getServerEnv } from "@/server/env";
import {
  ApiError,
  conflictError,
  invalidTokenError,
  notFoundError,
  tokenExpiredError,
} from "@/server/http/errors";
import { logger } from "@/server/logging/logger";
import { generateToken, hashToken } from "@/server/security/crypto";
import {
  type MemberInvitationStatus,
  getWeddingMemberInvitationModel,
} from "./models";
import { type InviteMemberInput } from "./schemas";

export const MEMBER_INVITE_TOKEN_PURPOSE = "member-invitation";
export const MEMBER_INVITE_TTL_DAYS = 7;
const MEMBER_INVITE_TTL_MS = MEMBER_INVITE_TTL_DAYS * 24 * 60 * 60 * 1000;

export interface MemberInvitationSummary {
  id: string;
  email: string;
  role: MembershipRole;
  status: MemberInvitationStatus;
  expiresAt: string;
  isExpired: boolean;
  createdAt: string;
}

export interface PublicMemberInvitation {
  email: string;
  role: MembershipRole;
  wedding: {
    brideName: string;
    groomName: string;
    weddingDate: string;
  };
  expiresAt: string;
  requiresLogin: boolean;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

export async function inviteMember(
  context: WorkspaceContext,
  input: InviteMemberInput,
  now = new Date(),
): Promise<MemberInvitationSummary> {
  await connectDB();
  const User = getUserModel();
  const Wedding = getWeddingModel();
  const WeddingMembership = getWeddingMembershipModel();
  const Invitation = getWeddingMemberInvitationModel();

  const weddingObjectId = new Types.ObjectId(context.weddingId);
  const emailNormalized = normalizeEmail(input.email);

  // Reject if this email already belongs to this wedding.
  const existingUser = await User.findOne({ emailNormalized }).select("_id").lean();
  if (existingUser) {
    const alreadyMember = await WeddingMembership.exists({
      weddingId: weddingObjectId,
      userId: existingUser._id,
    });
    if (alreadyMember) {
      throw conflictError("This person is already a member of your wedding workspace.");
    }
  }

  // Handle existing pending invite: block active duplicates, revoke stale expired ones.
  const existingPending = await Invitation.findOne({
    weddingId: weddingObjectId,
    emailNormalized,
    status: "PENDING",
  }).lean();

  if (existingPending) {
    if (existingPending.expiresAt.getTime() > now.getTime()) {
      throw conflictError("A pending invitation already exists for this email address.");
    }
    await Invitation.updateOne(
      { _id: existingPending._id, status: "PENDING" },
      { $set: { status: "REVOKED" } },
    );
  }

  const wedding = await Wedding.findOne({
    _id: weddingObjectId,
    deletedAt: null,
  })
    .select("brideName groomName title weddingDate timeZone")
    .lean();
  if (!wedding) {
    throw notFoundError("Wedding workspace was not found.");
  }

  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken, MEMBER_INVITE_TOKEN_PURPOSE);
  const expiresAt = new Date(now.getTime() + MEMBER_INVITE_TTL_MS);

  let invitation;
  try {
    invitation = await Invitation.create({
      weddingId: weddingObjectId,
      email: input.email,
      emailNormalized,
      role: input.role,
      tokenHash,
      status: "PENDING",
      invitedByUserId: new Types.ObjectId(context.user.id),
      acceptedByUserId: null,
      expiresAt,
      acceptedAt: null,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw conflictError("A pending invitation already exists for this email address.");
    }
    throw error;
  }

  const { APP_URL } = getServerEnv();
  const inviteUrl = `${APP_URL}/member-invite?token=${encodeURIComponent(rawToken)}`;
  const weddingTitle = wedding.title ?? `${wedding.groomName} & ${wedding.brideName}`;
  const emailContent = buildMemberInvitationEmail({
    weddingTitle,
    weddingDateLabel: formatWeddingDate(wedding.weddingDate, wedding.timeZone),
    inviterName: context.user.name,
    role: input.role,
    inviteUrl,
    expiresInDays: MEMBER_INVITE_TTL_DAYS,
  });

  try {
    await sendEmail({
      to: input.email,
      ...emailContent,
    });
  } catch (error) {
    await Invitation.deleteOne({ _id: invitation._id });
    logger.error("Member invitation email delivery failed", {
      operation: "members.invite",
      weddingId: context.weddingId,
      invitationId: invitation._id.toString(),
      error,
    });
    throw error;
  }

  return {
    id: invitation._id.toString(),
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    expiresAt: invitation.expiresAt.toISOString(),
    isExpired: false,
    createdAt: invitation.createdAt.toISOString(),
  };
}

export async function listPendingInvitations(
  weddingId: string,
  now = new Date(),
): Promise<MemberInvitationSummary[]> {
  await connectDB();
  const Invitation = getWeddingMemberInvitationModel();

  const records = await Invitation.find({
    weddingId: new Types.ObjectId(weddingId),
    status: "PENDING",
  })
    .sort({ createdAt: -1 })
    .lean();

  return records.map((record) => ({
    id: record._id.toString(),
    email: record.email,
    role: record.role,
    status: record.status,
    expiresAt: record.expiresAt.toISOString(),
    isExpired: record.expiresAt.getTime() <= now.getTime(),
    createdAt: record.createdAt.toISOString(),
  }));
}

export async function revokeMemberInvitation(
  weddingId: string,
  invitationId: string,
): Promise<void> {
  await connectDB();
  const Invitation = getWeddingMemberInvitationModel();

  const updated = await Invitation.findOneAndUpdate(
    {
      _id: new Types.ObjectId(invitationId),
      weddingId: new Types.ObjectId(weddingId),
      status: "PENDING",
    },
    { $set: { status: "REVOKED" } },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw notFoundError("Pending invitation was not found.");
  }
}

export interface AcceptedMemberInvitation {
  weddingId: string;
  role: MembershipRole;
}

export async function acceptMemberInvitation(
  userId: string,
  rawToken: string,
  now = new Date(),
): Promise<AcceptedMemberInvitation> {
  const { connection } = await connectDB();
  const Invitation = getWeddingMemberInvitationModel();
  const Wedding = getWeddingModel();
  const WeddingMembership = getWeddingMembershipModel();
  const User = getUserModel();

  const userObjectId = new Types.ObjectId(userId);
  const tokenHash = hashToken(rawToken, MEMBER_INVITE_TOKEN_PURPOSE);

  try {
    return await connection.transaction(async (session) => {
      const invitation = await Invitation.findOne({ tokenHash }).session(session).lean();
      if (!invitation || invitation.status === "REVOKED") {
        throw invalidTokenError("This invitation link is invalid or unavailable.");
      }

      if (invitation.status === "ACCEPTED") {
        throw conflictError(
          "This invitation has already been accepted.",
          "INVITATION_ALREADY_ACCEPTED",
        );
      }

      if (invitation.expiresAt.getTime() <= now.getTime()) {
        throw tokenExpiredError(
          "This invitation link has expired. Ask a wedding Admin to send a new invitation.",
        );
      }

      const user = await User.findById(userObjectId)
        .select("emailNormalized")
        .session(session)
        .lean();
      if (!user) {
        throw invalidTokenError("This invitation link is invalid or unavailable.");
      }

      if (user.emailNormalized !== invitation.emailNormalized) {
        throw new ApiError(
          403,
          "INVITATION_EMAIL_MISMATCH",
          "Sign in with the invited email address to accept this invitation.",
        );
      }

      const weddingExists = await Wedding.exists({
        _id: invitation.weddingId,
        deletedAt: null,
      }).session(session);
      if (!weddingExists) {
        throw invalidTokenError("This invitation link is invalid or unavailable.");
      }

      const existingMembership = await WeddingMembership.exists({
        userId: userObjectId,
      }).session(session);
      if (existingMembership) {
        throw conflictError(
          "Your account already belongs to a wedding workspace.",
          "ALREADY_HAS_WEDDING",
        );
      }

      const consumed = await Invitation.findOneAndUpdate(
        {
          _id: invitation._id,
          status: "PENDING",
          expiresAt: { $gt: now },
        },
        {
          $set: {
            status: "ACCEPTED",
            acceptedByUserId: userObjectId,
            acceptedAt: now,
          },
        },
        { returnDocument: "after", session },
      ).lean();

      if (!consumed) {
        const latest = await Invitation.findById(invitation._id)
          .select("status expiresAt")
          .session(session)
          .lean();
        if (latest?.status === "ACCEPTED") {
          throw conflictError(
            "This invitation has already been accepted.",
            "INVITATION_ALREADY_ACCEPTED",
          );
        }
        if (latest && latest.expiresAt.getTime() <= now.getTime()) {
          throw tokenExpiredError(
            "This invitation link has expired. Ask a wedding Admin to send a new invitation.",
          );
        }
        throw invalidTokenError("This invitation link is invalid or unavailable.");
      }

      await WeddingMembership.create(
        [
          {
            userId: userObjectId,
            weddingId: consumed.weddingId,
            role: consumed.role,
            joinedAt: now,
          },
        ],
        { session },
      );

      return {
        weddingId: consumed.weddingId.toString(),
        role: consumed.role,
      };
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw conflictError(
        "Your account already belongs to a wedding workspace.",
        "ALREADY_HAS_WEDDING",
      );
    }
    throw error;
  }
}

export async function getPublicMemberInvitation(
  rawToken: string,
  now = new Date(),
): Promise<PublicMemberInvitation> {
  await connectDB();
  const Invitation = getWeddingMemberInvitationModel();
  const Wedding = getWeddingModel();
  const User = getUserModel();

  const tokenHash = hashToken(rawToken, MEMBER_INVITE_TOKEN_PURPOSE);
  const invitation = await Invitation.findOne({ tokenHash }).lean();

  if (!invitation || invitation.status !== "PENDING") {
    throw invalidTokenError("This invitation link is invalid or unavailable.");
  }

  if (invitation.expiresAt.getTime() <= now.getTime()) {
    throw tokenExpiredError(
      "This invitation link has expired. Ask a wedding Admin to send a new invitation.",
    );
  }

  const wedding = await Wedding.findOne({
    _id: invitation.weddingId,
    deletedAt: null,
  })
    .select("brideName groomName weddingDate")
    .lean();
  if (!wedding) {
    throw invalidTokenError("This invitation link is invalid or unavailable.");
  }

  const accountExists = Boolean(await User.exists({ emailNormalized: invitation.emailNormalized }));

  return {
    email: invitation.email,
    role: invitation.role,
    wedding: {
      brideName: wedding.brideName,
      groomName: wedding.groomName,
      weddingDate: wedding.weddingDate,
    },
    expiresAt: invitation.expiresAt.toISOString(),
    requiresLogin: accountExists,
  };
}
