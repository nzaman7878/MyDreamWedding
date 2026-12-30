import "server-only";
import mongoose, { type Model, Schema } from "mongoose";
import { connectDB } from "../db/mongoose";
import { rateLimitedError } from "../http/errors";
import { hashToken } from "./crypto";

interface RateLimitCounterDoc {
  _id: string;
  count: number;
  expiresAt: Date;
}

const rateLimitCounterSchema = new Schema<RateLimitCounterDoc>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "rate_limit_counters" },
);

rateLimitCounterSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export function getRateLimitModel(): Model<RateLimitCounterDoc> {
  return (
    (mongoose.models.RateLimitCounter as Model<RateLimitCounterDoc> | undefined) ??
    mongoose.model<RateLimitCounterDoc>(
      "RateLimitCounter",
      rateLimitCounterSchema,
      "rate_limit_counters",
    )
  );
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

export interface RateLimitOptions {
  scope: string;
  key: string;
  limit: number;
  windowMs: number;
  now?: Date;
  secret?: string;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: Date;
  retryAfterSeconds: number;
}

export async function checkRateLimit(options: RateLimitOptions): Promise<RateLimitResult> {
  const { scope, key, limit, windowMs, secret } = options;
  if (!scope || !key) {
    throw new Error("Rate limit scope and key must not be empty");
  }
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError("Rate limit must be a positive integer");
  }
  if (!Number.isInteger(windowMs) || windowMs < 1000) {
    throw new RangeError("Rate limit windowMs must be an integer of at least 1000");
  }

  await connectDB();

  const nowMs = (options.now ?? new Date()).getTime();
  const windowStartMs = Math.floor(nowMs / windowMs) * windowMs;
  const windowEndMs = windowStartMs + windowMs;
  const keyHash = hashToken(key, `rate-limit:${scope}`, secret);
  const counterId = `${scope}:${windowStartMs}:${keyHash}`;
  const RateLimitCounter = getRateLimitModel();

  let count: number | undefined;
  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const updated = await RateLimitCounter.findOneAndUpdate(
        { _id: counterId },
        {
          $inc: { count: 1 },
          $setOnInsert: { expiresAt: new Date(windowEndMs) },
        },
        { upsert: true, returnDocument: "after" },
      ).lean();
      if (!updated) {
        throw new Error("Failed to update rate limit counter");
      }
      count = updated.count;
      break;
    } catch (error) {
      // Concurrent first-time upserts on the same _id can raise E11000; retry safely.
      if (isDuplicateKeyError(error) && attempt < maxAttempts - 1) {
        continue;
      }
      throw error;
    }
  }

  const finalCount = count ?? limit + 1;
  const allowed = finalCount <= limit;
  const remaining = Math.max(0, limit - finalCount);
  const resetAt = new Date(windowEndMs);
  const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil((windowEndMs - nowMs) / 1000));

  return { allowed, limit, remaining, resetAt, retryAfterSeconds };
}

export async function enforceRateLimit(
  options: RateLimitOptions,
  message?: string,
): Promise<RateLimitResult> {
  const result = await checkRateLimit(options);
  if (!result.allowed) {
    throw rateLimitedError(message, result.retryAfterSeconds);
  }
  return result;
}
