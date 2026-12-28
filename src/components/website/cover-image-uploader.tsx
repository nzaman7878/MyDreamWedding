"use client";

import { useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 10 * 1024 * 1024;

interface IssuedCoverAuth {
  uploadId: string;
  publicKey: string;
  uploadUrl: string;
  token: string;
  expire: number;
  signature: string;
  folder: string;
  fileName: string;
  isPrivateFile: true;
}

export interface CoverImageUploaderProps {
  targetType: "WEDDING" | "EVENT";
  eventId?: string;
  label: string;
  currentImageUrl: string | null;
  onUploaded: (newUrl: string) => void;
}

export function CoverImageUploader({
  targetType,
  eventId,
  label,
  currentImageUrl,
  onUploaded,
}: CoverImageUploaderProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError(null);
    setStatus(null);

    if (!ALLOWED_TYPES.has(file.type)) {
      setError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size < 1 || file.size > MAX_BYTES) {
      setError("Image size must be between 1 byte and 10 MiB.");
      return;
    }

    setUploading(true);
    try {
      // 1. Request short-lived server-signed ImageKit staging upload auth
      const authRes = await fetch("/api/uploads/covers/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          ...(targetType === "EVENT" ? { eventId } : {}),
          mimeType: file.type,
          sizeBytes: file.size,
        }),
      });
      if (!authRes.ok) {
        const payload = (await authRes.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(payload?.error?.message ?? "Unable to start cover upload.");
        return;
      }
      const { data: auth } = (await authRes.json()) as { data: IssuedCoverAuth };

      // 2. Upload directly from browser to ImageKit private staging folder
      const formData = new FormData();
      formData.append("file", file);
      formData.append("publicKey", auth.publicKey);
      formData.append("token", auth.token);
      formData.append("expire", String(auth.expire));
      formData.append("signature", auth.signature);
      formData.append("folder", auth.folder);
      formData.append("fileName", auth.fileName);
      formData.append("useUniqueFileName", "false");
      formData.append("isPrivateFile", "true");

      const uploadRes = await fetch(auth.uploadUrl, {
        method: "POST",
        body: formData,
      });
      if (!uploadRes.ok) {
        setError("Image upload failed. Your existing cover image has been preserved.");
        return;
      }
      const uploaded = (await uploadRes.json().catch(() => null)) as { fileId?: string } | null;
      if (!uploaded?.fileId) {
        setError("Image upload returned an unexpected response.");
        return;
      }

      // 3. Verify & promote staged image on server before updating DB reference
      const confirmRes = await fetch("/api/uploads/covers/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uploadId: auth.uploadId,
          fileId: uploaded.fileId,
        }),
      });
      if (!confirmRes.ok) {
        const payload = (await confirmRes.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(
          payload?.error?.message ??
            "Could not verify the uploaded image. Your previous cover is unchanged.",
        );
        return;
      }
      const { data } = (await confirmRes.json()) as { data: { coverImageUrl: string } };
      onUploaded(data.coverImageUrl);
      setStatus("Cover image updated.");
    } catch {
      setError("Network error while uploading. Your existing cover image is unchanged.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-sm">
      <p className="text-sm font-semibold text-on-surface">{label}</p>
      <div className="flex flex-wrap items-center gap-base">
        <div className="h-24 w-40 shrink-0 overflow-hidden rounded-sm border border-outline bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={currentImageUrl ?? "/images/hero-udaipur-wedding.jpg"}
            alt={label}
            className="h-full w-full object-cover"
          />
        </div>
        <div className="flex flex-col gap-xs">
          <label className="inline-flex min-h-[44px] w-fit cursor-pointer items-center justify-center rounded-sm border border-outline-strong bg-surface-elevated px-base text-sm font-medium text-on-surface transition-colors duration-[120ms] ease-out hover:border-primary hover:text-primary">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={uploading}
              onChange={(event) => void handleFileChange(event)}
            />
            {uploading ? "Uploading Cover..." : "Choose Cover Image"}
          </label>
          <p className="text-[12px] text-on-surface-secondary">
            JPEG, PNG, or WebP up to 10 MiB. Stored privately on ImageKit.
          </p>
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-[13px] text-error">
          {error}
        </p>
      ) : null}
      {status ? (
        <p role="status" className="text-[13px] text-success">
          {status}
        </p>
      ) : null}
      {uploading ? (
        <Button variant="ghost" size="sm" disabled className="w-fit">
          Verifying upload...
        </Button>
      ) : null}
    </div>
  );
}
