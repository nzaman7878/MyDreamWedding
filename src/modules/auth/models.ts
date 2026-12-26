import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export interface UserDocument {
  _id: Types.ObjectId;
  name: string;
  email: string;
  emailNormalized: string;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, maxlength: 254 },
    emailNormalized: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
  },
  { timestamps: true, collection: "users" },
);

userSchema.index({ emailNormalized: 1 }, { unique: true });

export interface SessionDocument {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  lastUsedAt: Date | null;
  createdAt: Date;
}

const sessionSchema = new Schema<SessionDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "sessions" },
);

sessionSchema.index({ tokenHash: 1 }, { unique: true });
sessionSchema.index({ userId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export interface PasswordResetTokenDocument {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

const passwordResetTokenSchema = new Schema<PasswordResetTokenDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "password_reset_tokens" },
);

passwordResetTokenSchema.index({ tokenHash: 1 }, { unique: true });
passwordResetTokenSchema.index({ userId: 1 });
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export function getUserModel(): Model<UserDocument> {
  return (
    (mongoose.models.User as Model<UserDocument> | undefined) ??
    mongoose.model<UserDocument>("User", userSchema, "users")
  );
}

export function getSessionModel(): Model<SessionDocument> {
  return (
    (mongoose.models.Session as Model<SessionDocument> | undefined) ??
    mongoose.model<SessionDocument>("Session", sessionSchema, "sessions")
  );
}

export function getPasswordResetTokenModel(): Model<PasswordResetTokenDocument> {
  return (
    (mongoose.models.PasswordResetToken as Model<PasswordResetTokenDocument> | undefined) ??
    mongoose.model<PasswordResetTokenDocument>(
      "PasswordResetToken",
      passwordResetTokenSchema,
      "password_reset_tokens",
    )
  );
}
