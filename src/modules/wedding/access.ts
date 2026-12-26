import "server-only";
import { Types } from "mongoose";
import { type ActiveSessionContext, requireSession } from "@/modules/auth/service";
import { connectDB } from "@/server/db/mongoose";
import { forbiddenError, notFoundError } from "@/server/http/errors";
import { type MembershipRole, getWeddingMembershipModel, getWeddingModel } from "./models";

export interface WorkspaceContext {
  sessionId: string;
  user: ActiveSessionContext["user"];
  membershipId: string;
  weddingId: string;
  role: MembershipRole;
}

export async function resolveWorkspaceContext(
  session: ActiveSessionContext,
): Promise<WorkspaceContext> {
  await connectDB();
  const WeddingMembership = getWeddingMembershipModel();
  const Wedding = getWeddingModel();

  const membership = await WeddingMembership.findOne({
    userId: new Types.ObjectId(session.user.id),
  }).lean();
  if (!membership) {
    throw forbiddenError("Create or join a wedding workspace to continue.");
  }

  const weddingExists = await Wedding.exists({
    _id: membership.weddingId,
    deletedAt: null,
  });
  if (!weddingExists) {
    throw notFoundError("Wedding workspace was not found.");
  }

  return {
    sessionId: session.sessionId,
    user: session.user,
    membershipId: membership._id.toString(),
    weddingId: membership.weddingId.toString(),
    role: membership.role,
  };
}

export async function requireWeddingMember(
  request: Request,
  allowedRoles?: readonly MembershipRole[],
): Promise<WorkspaceContext> {
  const session = await requireSession(request);
  const context = await resolveWorkspaceContext(session);

  if (allowedRoles && !allowedRoles.includes(context.role)) {
    throw forbiddenError("You do not have permission to perform this action.");
  }

  return context;
}

export async function requireWeddingAdmin(request: Request): Promise<WorkspaceContext> {
  return requireWeddingMember(request, ["ADMIN"]);
}
