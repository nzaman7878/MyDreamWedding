import "server-only";
import { type Types } from "mongoose";
import { connectDB } from "@/server/db/mongoose";
import { conflictError, unauthenticatedError } from "@/server/http/errors";
import { generateToken, hashPassword, hashToken, verifyPassword } from "@/server/security/crypto";
import {
  type UserWeddingMembershipSummary,
  getWeddingSummaryForUser,
} from "@/modules/wedding/service";
import { SESSION_TTL_MS, getSessionTokenFromRequest } from "./cookies";
import { getSessionModel, getUserModel } from "./models";
import { type LoginInput, type SignupInput, normalizeEmail } from "./schemas";

const SESSION_TOKEN_PURPOSE = "session";
const LAST_USED_UPDATE_INTERVAL_MS = 5 * 60 * 1000;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
}

export interface AuthSessionResult {
  user: PublicUser;
  hasWedding: boolean;
  session: {
    rawToken: string;
    expiresAt: Date;
  };
}

export interface ActiveSessionContext {
  sessionId: string;
  user: PublicUser;
  expiresAt: Date;
}

export interface CurrentUserResponse extends UserWeddingMembershipSummary {
  user: PublicUser;
}

let dummyPasswordHashPromise: Promise<string> | null = null;

function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword("timing-equalization-placeholder-password");
  }
  return dummyPasswordHashPromise;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

async function createSession(userId: Types.ObjectId, now = new Date()) {
  const Session = getSessionModel();
  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken, SESSION_TOKEN_PURPOSE);
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  await Session.create({
    userId,
    tokenHash,
    expiresAt,
    lastUsedAt: now,
  });

  return { rawToken, expiresAt };
}

export async function signup(input: SignupInput, now = new Date()): Promise<AuthSessionResult> {
  await connectDB();
  const User = getUserModel();
  const emailNormalized = normalizeEmail(input.email);

  const existing = await User.exists({ emailNormalized });
  if (existing) {
    throw conflictError("An account with this email already exists", "EMAIL_ALREADY_EXISTS");
  }

  const passwordHash = await hashPassword(input.password);
  let user;
  try {
    user = await User.create({
      name: input.name,
      email: input.email,
      emailNormalized,
      passwordHash,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw conflictError("An account with this email already exists", "EMAIL_ALREADY_EXISTS");
    }
    throw error;
  }

  const session = await createSession(user._id, now);
  const summary = await getWeddingSummaryForUser(user._id.toString());
  return {
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
    },
    hasWedding: summary.wedding !== null,
    session,
  };
}

export async function login(input: LoginInput, now = new Date()): Promise<AuthSessionResult> {
  await connectDB();
  const User = getUserModel();
  const emailNormalized = normalizeEmail(input.email);

  const user = await User.findOne({ emailNormalized }).select("+passwordHash").lean();
  if (!user) {
    // Perform a scrypt verification anyway so login latency does not reveal whether the email exists.
    await verifyPassword(input.password, await getDummyPasswordHash());
    throw unauthenticatedError("Invalid email or password.");
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    throw unauthenticatedError("Invalid email or password.");
  }

  const session = await createSession(user._id, now);
  const summary = await getWeddingSummaryForUser(user._id.toString());
  return {
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
    },
    hasWedding: summary.wedding !== null,
    session,
  };
}

export async function getSessionContext(
  rawToken: string | null,
  now = new Date(),
): Promise<ActiveSessionContext | null> {
  if (!rawToken) return null;

  await connectDB();
  const Session = getSessionModel();
  const User = getUserModel();
  const tokenHash = hashToken(rawToken, SESSION_TOKEN_PURPOSE);

  const session = await Session.findOne({ tokenHash }).lean();
  if (!session) return null;

  if (session.expiresAt.getTime() <= now.getTime()) {
    await Session.deleteOne({ _id: session._id });
    return null;
  }

  const user = await User.findById(session.userId).lean();
  if (!user) {
    await Session.deleteOne({ _id: session._id });
    return null;
  }

  const lastUsedMs = session.lastUsedAt?.getTime() ?? 0;
  if (now.getTime() - lastUsedMs >= LAST_USED_UPDATE_INTERVAL_MS) {
    await Session.updateOne({ _id: session._id }, { $set: { lastUsedAt: now } });
  }

  return {
    sessionId: session._id.toString(),
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
    },
    expiresAt: session.expiresAt,
  };
}

export async function requireSession(
  request: Request,
  now = new Date(),
): Promise<ActiveSessionContext> {
  const context = await getSessionContext(getSessionTokenFromRequest(request), now);
  if (!context) {
    throw unauthenticatedError();
  }
  return context;
}

export async function logoutSession(sessionId: string): Promise<void> {
  await connectDB();
  const Session = getSessionModel();
  await Session.deleteOne({ _id: sessionId });
}

export async function getCurrentUser(context: ActiveSessionContext): Promise<CurrentUserResponse> {
  const summary = await getWeddingSummaryForUser(context.user.id);
  return {
    user: context.user,
    membership: summary.membership,
    wedding: summary.wedding,
  };
}
