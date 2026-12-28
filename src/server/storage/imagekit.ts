import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { getServerEnv } from "@/server/env";
import { externalServiceError, uploadError } from "@/server/http/errors";
import { logger } from "@/server/logging/logger";

export const IMAGEKIT_API_BASE = "https://api.imagekit.io/v1";
export const IMAGEKIT_UPLOAD_URL = "https://upload.imagekit.io/api/v1/files/upload";
const REQUEST_TIMEOUT_MS = 10_000;

export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const MIME_TO_EXT: Record<AllowedImageMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const MIME_TO_ALLOWED_EXTS: Record<AllowedImageMimeType, readonly string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
};

export const MIN_IMAGE_BYTES = 1;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MiB
export const UPLOAD_AUTH_TTL_SECONDS = 600; // 10 min
export const SIGNED_URL_TTL_SECONDS = 900; // 15 min

const SAFE_SEGMENT = /^[A-Za-z0-9_-]{1,100}$/;

function assertSafeSegment(segment: string, label: string): string {
  if (!SAFE_SEGMENT.test(segment)) {
    throw uploadError(`Invalid ${label}`);
  }
  return segment;
}

function getBasicAuthHeader(privateKey: string): string {
  return `Basic ${Buffer.from(`${privateKey}:`, "utf8").toString("base64")}`;
}

export function normalizeImageKitPath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed || trimmed.includes("..") || trimmed.includes("\\")) {
    throw uploadError("Invalid storage path");
  }
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeading.replace(/\/{2,}/g, "/");
}

export function buildStagingFolder(weddingId: string, scope: "covers" | "photos"): string {
  const safeWeddingId = assertSafeSegment(weddingId, "wedding identifier");
  return `/weddings/${safeWeddingId}/staging/${scope}`;
}

export function buildFinalFolder(weddingId: string, scope: "covers" | "photos"): string {
  const safeWeddingId = assertSafeSegment(weddingId, "wedding identifier");
  return `/weddings/${safeWeddingId}/final/${scope}`;
}

export function buildImageFileName(fileUuid: string, mimeType: AllowedImageMimeType): string {
  const safeId = assertSafeSegment(fileUuid, "file identifier");
  return `${safeId}.${MIME_TO_EXT[mimeType]}`;
}

export interface ImageKitUploadAuthParams {
  publicKey: string;
  uploadUrl: string;
  token: string;
  expire: number;
  signature: string;
  folder: string;
  fileName: string;
  isPrivateFile: true;
  finalFolder: string;
  finalFileName: string;
  stagingPath: string;
  finalPath: string;
  expiresAt: string;
}

export function createImageKitUploadAuth(options: {
  weddingId: string;
  scope: "covers" | "photos";
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  now?: Date;
  ttlSeconds?: number;
}): ImageKitUploadAuthParams {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(options.mimeType)) {
    throw uploadError("Only JPEG, PNG, and WebP images are supported.", {
      mimeType: "Use image/jpeg, image/png, or image/webp",
    });
  }
  if (
    !Number.isInteger(options.sizeBytes) ||
    options.sizeBytes < MIN_IMAGE_BYTES ||
    options.sizeBytes > MAX_IMAGE_BYTES
  ) {
    throw uploadError("Image file size must be between 1 byte and 10 MiB.", {
      sizeBytes: "Maximum file size is 10 MiB",
    });
  }

  const { IMAGEKIT_PUBLIC_KEY, IMAGEKIT_PRIVATE_KEY } = getServerEnv();
  const now = options.now ?? new Date();
  const ttlSeconds = Math.max(60, Math.min(options.ttlSeconds ?? UPLOAD_AUTH_TTL_SECONDS, 3599));
  const expire = Math.floor(now.getTime() / 1000) + ttlSeconds;
  const token = randomUUID();
  const signature = createHmac("sha1", IMAGEKIT_PRIVATE_KEY)
    .update(`${token}${expire}`, "utf8")
    .digest("hex");

  const stagingId = randomUUID();
  const finalId = randomUUID();
  const folder = buildStagingFolder(options.weddingId, options.scope);
  const fileName = buildImageFileName(stagingId, options.mimeType);
  const finalFolder = buildFinalFolder(options.weddingId, options.scope);
  const finalFileName = buildImageFileName(finalId, options.mimeType);

  return {
    publicKey: IMAGEKIT_PUBLIC_KEY,
    uploadUrl: IMAGEKIT_UPLOAD_URL,
    token,
    expire,
    signature,
    folder,
    fileName,
    isPrivateFile: true,
    finalFolder,
    finalFileName,
    stagingPath: `${folder}/${fileName}`,
    finalPath: `${finalFolder}/${finalFileName}`,
    expiresAt: new Date(expire * 1000).toISOString(),
  };
}

export interface ImageKitFileDetails {
  fileId: string;
  filePath: string;
  name: string;
  size: number;
  fileType: string;
  mime: string | null;
  isPrivateFile: boolean;
  width: number | null;
  height: number | null;
}

export async function getImageKitFileDetails(fileId: string): Promise<ImageKitFileDetails | null> {
  const safeFileId = fileId.trim();
  if (!safeFileId || safeFileId.length > 120) {
    throw uploadError("Invalid storage file identifier.");
  }

  const { IMAGEKIT_PRIVATE_KEY } = getServerEnv();
  let response: Response;
  try {
    response = await fetch(`${IMAGEKIT_API_BASE}/files/${encodeURIComponent(safeFileId)}/details`, {
      method: "GET",
      headers: {
        Authorization: getBasicAuthHeader(IMAGEKIT_PRIVATE_KEY),
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    logger.warn("ImageKit file details request failed", {
      operation: "imagekit.details",
      error,
    });
    throw externalServiceError("Image storage is temporarily unavailable.", 503);
  }

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    logger.warn("ImageKit file details returned error status", {
      operation: "imagekit.details",
      status: response.status,
    });
    throw externalServiceError("Image storage is temporarily unavailable.", 503);
  }

  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data || typeof data.fileId !== "string" || typeof data.filePath !== "string") {
    throw externalServiceError("Image storage returned unexpected file metadata.", 502);
  }

  return {
    fileId: data.fileId,
    filePath: normalizeImageKitPath(data.filePath),
    name: typeof data.name === "string" ? data.name : "",
    size: typeof data.size === "number" ? data.size : 0,
    fileType: typeof data.fileType === "string" ? data.fileType : "",
    mime: typeof data.mime === "string" ? data.mime.toLowerCase() : null,
    isPrivateFile: data.isPrivateFile === true,
    width: typeof data.width === "number" ? data.width : null,
    height: typeof data.height === "number" ? data.height : null,
  };
}

function getFileExtension(nameOrPath: string): string {
  const parts = nameOrPath.split(".");
  return parts.length > 1 ? (parts[parts.length - 1] ?? "").toLowerCase() : "";
}

export async function verifyStagedImageKitUpload(options: {
  fileId: string;
  expectedStagingPath: string;
  expectedMimeType: AllowedImageMimeType;
  expectedSizeBytes?: number;
  expiresAt: Date;
  now?: Date;
}): Promise<ImageKitFileDetails> {
  const now = options.now ?? new Date();
  if (now.getTime() > options.expiresAt.getTime()) {
    throw uploadError("This upload authorization has expired. Please upload the image again.");
  }

  const details = await getImageKitFileDetails(options.fileId);
  if (!details) {
    throw uploadError("Uploaded image could not be found in staging storage.");
  }

  const expectedPath = normalizeImageKitPath(options.expectedStagingPath);
  if (details.filePath !== expectedPath) {
    throw uploadError("Uploaded image path does not match the authorized staging location.");
  }

  if (!details.isPrivateFile) {
    throw uploadError("Uploaded image must be stored as a private file.");
  }

  if (details.size < MIN_IMAGE_BYTES || details.size > MAX_IMAGE_BYTES) {
    throw uploadError("Uploaded image size is outside the allowed 1 B to 10 MiB limit.");
  }

  if (options.expectedSizeBytes !== undefined && details.size !== options.expectedSizeBytes) {
    throw uploadError("Uploaded image size does not match the declared file size.");
  }

  if (details.fileType !== "image") {
    throw uploadError("Uploaded file is not a valid image.");
  }

  if (details.mime && details.mime !== options.expectedMimeType) {
    throw uploadError("Uploaded image format does not match the declared content type.");
  }

  const ext = getFileExtension(details.name || details.filePath);
  if (ext && !MIME_TO_ALLOWED_EXTS[options.expectedMimeType].includes(ext)) {
    throw uploadError("Uploaded image file extension does not match its content type.");
  }

  return details;
}

export async function moveImageKitFile(
  sourceFilePath: string,
  destinationFolder: string,
): Promise<string> {
  const normalizedSource = normalizeImageKitPath(sourceFilePath);
  const normalizedDest = normalizeImageKitPath(destinationFolder).replace(/\/$/, "");
  const fileName = normalizedSource.split("/").pop();
  if (!fileName) {
    throw uploadError("Invalid source file path.");
  }

  const { IMAGEKIT_PRIVATE_KEY } = getServerEnv();
  let response: Response;
  try {
    response = await fetch(`${IMAGEKIT_API_BASE}/files/move`, {
      method: "POST",
      headers: {
        Authorization: getBasicAuthHeader(IMAGEKIT_PRIVATE_KEY),
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sourceFilePath: normalizedSource,
        destinationPath: `${normalizedDest}/`,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    logger.warn("ImageKit move file request failed", {
      operation: "imagekit.move",
      error,
    });
    throw externalServiceError("Unable to finalize image storage right now.", 503);
  }

  if (!response.ok) {
    logger.warn("ImageKit move file returned error status", {
      operation: "imagekit.move",
      status: response.status,
    });
    throw externalServiceError("Unable to finalize image storage right now.", 503);
  }

  return `${normalizedDest}/${fileName}`;
}

export async function deleteImageKitFile(fileId: string): Promise<{ deleted: boolean }> {
  const safeFileId = fileId.trim();
  if (!safeFileId || safeFileId.length > 120) {
    throw uploadError("Invalid storage file identifier.");
  }

  const { IMAGEKIT_PRIVATE_KEY } = getServerEnv();
  let response: Response;
  try {
    response = await fetch(`${IMAGEKIT_API_BASE}/files/${encodeURIComponent(safeFileId)}`, {
      method: "DELETE",
      headers: {
        Authorization: getBasicAuthHeader(IMAGEKIT_PRIVATE_KEY),
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    logger.warn("ImageKit delete file request failed", {
      operation: "imagekit.delete",
      error,
    });
    throw externalServiceError("Unable to delete image from storage right now.", 503);
  }

  if (response.status === 404) {
    return { deleted: false };
  }
  if (!response.ok) {
    logger.warn("ImageKit delete file returned error status", {
      operation: "imagekit.delete",
      status: response.status,
    });
    throw externalServiceError("Unable to delete image from storage right now.", 503);
  }

  return { deleted: true };
}

export function signImageKitPrivateUrl(options: {
  filePath: string;
  expireSeconds?: number;
  now?: Date;
  transformation?: string;
  attachment?: boolean;
}): string {
  const { IMAGEKIT_URL_ENDPOINT, IMAGEKIT_PRIVATE_KEY } = getServerEnv();
  const baseEndpoint = IMAGEKIT_URL_ENDPOINT.replace(/\/+$/, "");
  const normalizedPath = normalizeImageKitPath(options.filePath).replace(/^\/+/, "");
  const transformSegment = options.transformation
    ? `tr:${options.transformation.replace(/^\/+|\/+$/g, "")}/`
    : "";
  const queryPart = options.attachment ? "?ik-attachment=true" : "";
  const pathToSign = `${transformSegment}${normalizedPath}${queryPart}`;

  const now = options.now ?? new Date();
  const ttl = Math.max(60, Math.min(options.expireSeconds ?? SIGNED_URL_TTL_SECONDS, 86_400));
  const expireTimestamp = String(Math.floor(now.getTime() / 1000) + ttl);

  const signature = createHmac("sha1", IMAGEKIT_PRIVATE_KEY)
    .update(`${pathToSign}${expireTimestamp}`, "utf8")
    .digest("hex");

  const separator = queryPart ? "&" : "?";
  return `${baseEndpoint}/${pathToSign}${separator}ik-t=${expireTimestamp}&ik-s=${signature}`;
}
