import "server-only";
import { connectDB } from "@/server/db/mongoose";
import { sendEmail } from "@/server/email/resend";
import { buildPasswordResetEmail } from "@/server/email/templates";
import { getServerEnv } from "@/server/env";
import { invalidTokenError, tokenExpiredError } from "@/server/http/errors";
import { logger } from "@/server/logging/logger";
import { generateToken, hashPassword, hashToken } from "@/server/security/crypto";
import { getPasswordResetTokenModel, getSessionModel, getUserModel } from "./models";
import { type ForgotPasswordInput, type ResetPasswordInput, normalizeEmail } from "./schemas";

const PASSWORD_RESET_TOKEN_PURPOSE = "password-reset";
export const PASSWORD_RESET_TTL_MINUTES = 60;
export const PASSWORD_RESET_TTL_MS = PASSWORD_RESET_TTL_MINUTES * 60 * 1000;

export async function requestPasswordReset(
  input: ForgotPasswordInput,
  now = new Date(),
): Promise<void> {
  await connectDB();
  const User = getUserModel();
  const PasswordResetToken = getPasswordResetTokenModel();
  const emailNormalized = normalizeEmail(input.email);

  const user = await User.findOne({ emailNormalized }).lean();
  if (!user) {
    return;
  }

  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken, PASSWORD_RESET_TOKEN_PURPOSE);
  const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

  const tokenRecord = await PasswordResetToken.create({
    userId: user._id,
    tokenHash,
    expiresAt,
    usedAt: null,
  });

  const { APP_URL } = getServerEnv();
  const resetUrl = `${APP_URL}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const emailContent = buildPasswordResetEmail({
    recipientName: user.name,
    resetUrl,
    expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
  });

  try {
    await sendEmail({
      to: user.email,
      ...emailContent,
    });
  } catch (error) {
    // Remove unsent reset tokens and swallow provider errors so known vs unknown emails remain indistinguishable.
    await PasswordResetToken.deleteOne({ _id: tokenRecord._id });
    logger.error("Password reset email delivery failed", {
      operation: "auth.forgot_password",
      userId: user._id.toString(),
      error,
    });
  }
}

export async function resetPassword(input: ResetPasswordInput, now = new Date()): Promise<void> {
  const { connection } = await connectDB();
  const User = getUserModel();
  const Session = getSessionModel();
  const PasswordResetToken = getPasswordResetTokenModel();
  const tokenHash = hashToken(input.token, PASSWORD_RESET_TOKEN_PURPOSE);

  // Hash outside the transaction so scrypt CPU work does not hold locks open.
  const passwordHash = await hashPassword(input.password);

  await connection.transaction(async (session) => {
    const claimed = await PasswordResetToken.findOneAndUpdate(
      {
        tokenHash,
        usedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { usedAt: now } },
      { returnDocument: "after", session },
    ).lean();

    if (!claimed) {
      const existing = await PasswordResetToken.findOne({ tokenHash }).session(session).lean();
      if (existing && existing.expiresAt.getTime() <= now.getTime()) {
        throw tokenExpiredError("This password reset link has expired. Please request a new one.");
      }
      throw invalidTokenError("This password reset link is invalid or has already been used.");
    }

    const userUpdate = await User.updateOne(
      { _id: claimed.userId },
      { $set: { passwordHash } },
      { session },
    );
    if (userUpdate.matchedCount === 0) {
      throw invalidTokenError("This password reset link is invalid or has already been used.");
    }

    // Invalidate any other outstanding reset links and revoke all active sessions.
    await PasswordResetToken.updateMany(
      { userId: claimed.userId, _id: { $ne: claimed._id }, usedAt: null },
      { $set: { usedAt: now } },
      { session },
    );
    await Session.deleteMany({ userId: claimed.userId }, { session });
  });
}
