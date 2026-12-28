import "server-only";
import { createHmac } from "node:crypto";
import { getServerEnv } from "@/server/env";
import { generateToken, hashToken } from "@/server/security/crypto";

export const GALLERY_TOKEN_PURPOSE = "gallery";
export const GALLERY_DERIVATION_DOMAIN = "gallery-link";

export function generateGalleryTokenSeed(): string {
  return generateToken(32);
}

/**
 * Deterministically derives the high-entropy public gallery token from a non-secret
 * per-gallery random seed and the server HMAC secret. Only `tokenSeed` and the
 * lookup `tokenHash` are persisted in MongoDB; the raw token is never stored.
 */
export function deriveGalleryToken(
  weddingId: string,
  tokenSeed: string,
  secret?: string,
): string {
  const key = secret ?? getServerEnv().TOKEN_HMAC_SECRET;
  if (key.length === 0) {
    throw new Error("HMAC secret must not be empty");
  }
  if (weddingId.length === 0 || tokenSeed.length === 0) {
    throw new Error("Wedding ID and token seed must not be empty");
  }
  return createHmac("sha256", key)
    .update(`${GALLERY_DERIVATION_DOMAIN}:${weddingId}:${tokenSeed}`, "utf8")
    .digest("base64url");
}

export function hashGalleryToken(rawToken: string, secret?: string): string {
  return hashToken(rawToken, GALLERY_TOKEN_PURPOSE, secret);
}

export function buildGallerySharePath(rawToken: string): string {
  return `/gallery/${encodeURIComponent(rawToken)}`;
}

export function buildGalleryShareUrl(rawToken: string, appUrl?: string): string {
  const baseUrl = (appUrl ?? getServerEnv().APP_URL).replace(/\/+$/, "");
  return `${baseUrl}${buildGallerySharePath(rawToken)}`;
}
