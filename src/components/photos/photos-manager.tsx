"use client";

import Link from "next/link";
import { useEffect, useState, type ChangeEvent } from "react";
import { Badge, Button, EmptyState, SelectField } from "@/components/ui";
import type { PhotoAlbumItem } from "@/modules/photos/service";
import type { CursorPagination } from "@/server/http/response";

export interface PhotoAlbumOption {
  id: string;
  name: string;
  archived: boolean;
}

interface IssuedPhotoAuth {
  photoId: string;
  publicKey: string;
  uploadUrl: string;
  token: string;
  expire: number;
  signature: string;
  folder: string;
  fileName: string;
  isPrivateFile: true;
}

interface UploadQueueItem {
  id: string;
  name: string;
  status: "QUEUED" | "UPLOADING" | "READY" | "FAILED";
  error?: string;
}

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES_PER_SELECTION = 20;

interface ErrorPayload {
  error?: { message?: string };
}

export interface PhotosManagerProps {
  initialPhotos: PhotoAlbumItem[];
  initialPagination: CursorPagination;
  events: PhotoAlbumOption[];
}

export function PhotosManager({
  initialPhotos,
  initialPagination,
  events,
}: PhotosManagerProps) {
  const [photos, setPhotos] = useState<PhotoAlbumItem[]>(initialPhotos);
  const [nextCursor, setNextCursor] = useState<string | null>(initialPagination.nextCursor);
  const [activeFilter, setActiveFilter] = useState<string>("all"); // "all" | "other" | eventId
  const [uploadEventId, setUploadEventId] = useState<string>("");
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const activeEvents = events.filter((e) => !e.archived);
  const activeLightboxPhoto = lightboxIndex !== null ? photos[lightboxIndex] ?? null : null;

  function closeLightbox() {
    setLightboxIndex(null);
    setConfirmDeleteId(null);
    setDeleteError(null);
  }

  function stepLightbox(delta: number) {
    setConfirmDeleteId(null);
    setDeleteError(null);
    setLightboxIndex((prev) => {
      if (prev === null) return null;
      const next = prev + delta;
      if (next < 0 || next >= photos.length) return prev;
      return next;
    });
  }

  useEffect(() => {
    if (lightboxIndex === null) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (confirmDeleteId !== null) {
          if (deletingId === null) {
            setConfirmDeleteId(null);
            setDeleteError(null);
          }
        } else {
          setLightboxIndex(null);
          setDeleteError(null);
        }
      } else if (event.key === "ArrowLeft" && confirmDeleteId === null) {
        setLightboxIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
      } else if (event.key === "ArrowRight" && confirmDeleteId === null) {
        setLightboxIndex((prev) =>
          prev !== null && prev < photos.length - 1 ? prev + 1 : prev,
        );
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxIndex, photos.length, confirmDeleteId, deletingId]);

  async function fetchPhotos(filterValue: string, cursor?: string | null) {
    const isLoadMore = Boolean(cursor);
    if (isLoadMore) {
      setLoadingMore(true);
    } else {
      setLoadingList(true);
    }
    setErrorMessage(null);

    try {
      const params = new URLSearchParams({ limit: "24" });
      if (filterValue !== "all") params.set("eventId", filterValue);
      if (cursor) params.set("cursor", cursor);

      const response = await fetch(`/api/photos?${params.toString()}`);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setErrorMessage(payload?.error?.message ?? "Unable to load photos.");
        return;
      }
      const payload = (await response.json()) as {
        data: PhotoAlbumItem[];
        pagination: CursorPagination;
      };
      if (isLoadMore) {
        setPhotos((prev) => [...prev, ...payload.data]);
      } else {
        setPhotos(payload.data);
        setActiveFilter(filterValue);
        closeLightbox();
      }
      setNextCursor(payload.pagination.nextCursor);
    } catch {
      setErrorMessage("Unable to reach the server. Please try again.");
    } finally {
      setLoadingList(false);
      setLoadingMore(false);
    }
  }

  async function handleFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (selected.length === 0) return;

    setErrorMessage(null);
    if (selected.length > MAX_FILES_PER_SELECTION) {
      setErrorMessage(`Select up to ${MAX_FILES_PER_SELECTION} photos at a time.`);
      return;
    }

    const queue: UploadQueueItem[] = selected.map((file, idx) => ({
      id: `${Date.now()}-${idx}`,
      name: file.name,
      status: "QUEUED",
    }));
    setUploadQueue(queue);
    setUploading(true);

    let anyUploaded = false;

    for (let i = 0; i < selected.length; i += 1) {
      const file = selected[i]!;
      const qid = queue[i]!.id;

      if (!ALLOWED_TYPES.has(file.type)) {
        setUploadQueue((prev) =>
          prev.map((item) =>
            item.id === qid
              ? { ...item, status: "FAILED", error: "Only JPEG, PNG, and WebP allowed" }
              : item,
          ),
        );
        continue;
      }
      if (file.size < 1 || file.size > MAX_BYTES) {
        setUploadQueue((prev) =>
          prev.map((item) =>
            item.id === qid
              ? { ...item, status: "FAILED", error: "File must be between 1 B and 10 MiB" }
              : item,
          ),
        );
        continue;
      }

      setUploadQueue((prev) =>
        prev.map((item) => (item.id === qid ? { ...item, status: "UPLOADING" } : item)),
      );

      try {
        // 1. Issue signed ImageKit staging upload auth
        const issueRes = await fetch("/api/photos/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId: uploadEventId || null,
            originalFilename: file.name,
            contentType: file.type,
            sizeBytes: file.size,
          }),
        });
        if (!issueRes.ok) {
          const payload = (await issueRes.json().catch(() => null)) as ErrorPayload | null;
          throw new Error(payload?.error?.message ?? "Could not authorize upload");
        }
        const { data: auth } = (await issueRes.json()) as { data: IssuedPhotoAuth };

        // 2. Upload directly to ImageKit private staging folder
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

        const uploadRes = await fetch(auth.uploadUrl, { method: "POST", body: formData });
        if (!uploadRes.ok) {
          throw new Error("Upload to storage failed");
        }
        const uploaded = (await uploadRes.json().catch(() => null)) as { fileId?: string } | null;
        if (!uploaded?.fileId) {
          throw new Error("Storage returned an unexpected response");
        }

        // 3. Confirm and promote atomically to READY
        const confirmRes = await fetch("/api/photos/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ photoId: auth.photoId, fileId: uploaded.fileId }),
        });
        if (!confirmRes.ok) {
          const payload = (await confirmRes.json().catch(() => null)) as ErrorPayload | null;
          throw new Error(payload?.error?.message ?? "Could not verify uploaded photo");
        }

        anyUploaded = true;
        setUploadQueue((prev) =>
          prev.map((item) => (item.id === qid ? { ...item, status: "READY" } : item)),
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "Upload failed";
        setUploadQueue((prev) =>
          prev.map((item) =>
            item.id === qid ? { ...item, status: "FAILED", error: message } : item,
          ),
        );
      }
    }

    setUploading(false);
    if (anyUploaded) {
      await fetchPhotos(activeFilter, null);
    }
  }

  async function handleDownload(photo: PhotoAlbumItem) {
    setDownloadingId(photo.id);
    setErrorMessage(null);
    try {
      const response = await fetch(`/api/photos/${photo.id}/download`);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setErrorMessage(payload?.error?.message ?? "Unable to prepare download link.");
        return;
      }
      const { data } = (await response.json()) as {
        data: { downloadUrl: string; fileName: string };
      };
      const anchor = document.createElement("a");
      anchor.href = data.downloadUrl;
      anchor.download = data.fileName;
      anchor.rel = "noopener noreferrer";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch {
      setErrorMessage("Unable to prepare download link.");
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleConfirmDelete(photo: PhotoAlbumItem) {
    setDeletingId(photo.id);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/photos/${photo.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setDeleteError(
          payload?.error?.message ?? "Unable to delete this photo right now. Please try again.",
        );
        return;
      }

      const remaining = photos.filter((item) => item.id !== photo.id);
      setPhotos(remaining);
      setConfirmDeleteId(null);
      setDeleteError(null);
      if (remaining.length === 0) {
        setLightboxIndex(null);
      } else {
        setLightboxIndex((prev) => {
          if (prev === null) return null;
          return Math.min(prev, remaining.length - 1);
        });
      }
    } catch {
      setDeleteError("Unable to reach the server. Please retry deleting this photo.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-xl">
      <div className="flex flex-wrap items-start justify-between gap-base border-b border-outline pb-lg">
        <div>
          <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
            Memories
          </p>
          <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
            Private Photo Albums
          </h1>
          <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
            Upload, organize, and download private ceremony photographs via expiring signed URLs.
          </p>
        </div>
        <Link
          href="/app/photos/qr"
          className="inline-flex min-h-[44px] items-center justify-center rounded-sm border border-outline-strong bg-surface-elevated px-base py-sm text-sm font-medium text-on-surface transition-colors duration-[120ms] ease-out hover:border-primary hover:text-primary"
        >
          Guest Gallery &amp; QR
        </Link>
      </div>

      {/* Upload bar */}
      <section
        aria-label="Upload photos"
        className="flex flex-wrap items-end gap-base rounded-md border border-outline bg-surface-elevated p-base sm:p-lg"
      >
        <SelectField
          label="Upload to album"
          name="uploadEventId"
          placeholder="Wedding Memories (General)"
          options={activeEvents.map((e) => ({ value: e.id, label: e.name }))}
          wrapperClassName="min-w-[200px] flex-1"
          value={uploadEventId}
          onChange={(event) => setUploadEventId(event.target.value)}
        />
        <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-surface">
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={uploading}
            onChange={(event) => void handleFilesSelected(event)}
          />
          {uploading ? "Uploading Photos..." : "Upload Photos (up to 20)"}
        </label>
      </section>

      {uploadQueue.length > 0 ? (
        <section
          aria-label="Upload progress"
          className="flex flex-col gap-sm rounded-md border border-outline bg-surface-elevated p-base"
        >
          <div className="flex items-center justify-between gap-base">
            <h2 className="text-sm font-semibold text-on-surface">Upload Queue</h2>
            {!uploading ? (
              <Button variant="ghost" size="sm" onClick={() => setUploadQueue([])}>
                Clear
              </Button>
            ) : null}
          </div>
          <ul className="divide-y divide-outline text-sm">
            {uploadQueue.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-sm py-xs">
                <span className="truncate text-on-surface">{item.name}</span>
                <div className="flex items-center gap-sm">
                  {item.error ? (
                    <span className="text-[12px] text-error">{item.error}</span>
                  ) : null}
                  <Badge
                    variant={
                      item.status === "READY"
                        ? "success"
                        : item.status === "FAILED"
                          ? "error"
                          : item.status === "UPLOADING"
                            ? "primary"
                            : "neutral"
                    }
                  >
                    {item.status === "READY"
                      ? "Ready"
                      : item.status === "FAILED"
                        ? "Failed"
                        : item.status === "UPLOADING"
                          ? "Uploading"
                          : "Queued"}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Album filter tabs */}
      <div className="flex flex-wrap gap-xs border-b border-outline pb-sm">
        <Button
          variant={activeFilter === "all" ? "primary" : "outline"}
          size="sm"
          disabled={loadingList}
          onClick={() => void fetchPhotos("all", null)}
        >
          All Photos
        </Button>
        <Button
          variant={activeFilter === "other" ? "primary" : "outline"}
          size="sm"
          disabled={loadingList}
          onClick={() => void fetchPhotos("other", null)}
        >
          Wedding Memories
        </Button>
        {events.map((ev) => (
          <Button
            key={ev.id}
            variant={activeFilter === ev.id ? "primary" : "outline"}
            size="sm"
            disabled={loadingList}
            onClick={() => void fetchPhotos(ev.id, null)}
          >
            {ev.archived ? `${ev.name} (archived)` : ev.name}
          </Button>
        ))}
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-sm leading-[22px] text-on-error-subtle"
        >
          {errorMessage}
        </div>
      ) : null}

      {photos.length === 0 ? (
        <EmptyState
          title="No photos in this album yet"
          description="Upload a JPEG, PNG or WebP photo. To collect photos from guests, enable guest uploads and share the private link."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-sm sm:grid-cols-3 md:grid-cols-4">
            {photos.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => setLightboxIndex(index)}
                className="group relative aspect-square cursor-pointer overflow-hidden rounded-sm border border-outline bg-surface-muted text-left focus-visible:ring-2 focus-visible:ring-primary"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.thumbnailUrl}
                  alt={photo.originalFilename}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                />
              </button>
            ))}
          </div>

          {nextCursor ? (
            <div className="flex justify-center pt-base">
              <Button
                variant="outline"
                isLoading={loadingMore}
                onClick={() => void fetchPhotos(activeFilter, nextCursor)}
              >
                Load More Photos
              </Button>
            </div>
          ) : null}
        </>
      )}

      {/* Lightbox */}
      {activeLightboxPhoto && lightboxIndex !== null ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeLightboxPhoto.originalFilename}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#252824]/85 p-base sm:p-xl"
        >
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-md border border-outline bg-surface-elevated">
            <div className="flex flex-wrap items-center justify-between gap-sm border-b border-outline px-base py-sm">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-on-surface">
                  {activeLightboxPhoto.originalFilename}
                </p>
                <p className="text-[12px] text-on-surface-secondary">
                  {activeLightboxPhoto.eventName
                    ? `${activeLightboxPhoto.eventName}${
                        activeLightboxPhoto.eventArchived ? " (archived)" : ""
                      }`
                    : "Wedding Memories"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-xs">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={deletingId !== null}
                  isLoading={downloadingId === activeLightboxPhoto.id}
                  onClick={() => void handleDownload(activeLightboxPhoto)}
                >
                  Download
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={deletingId !== null}
                  className="border-error/40 text-error hover:border-error hover:bg-error-subtle hover:text-on-error-subtle"
                  onClick={() => {
                    setConfirmDeleteId(activeLightboxPhoto.id);
                    setDeleteError(null);
                  }}
                >
                  Delete Photo
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={deletingId !== null}
                  onClick={closeLightbox}
                >
                  Close
                </Button>
              </div>
            </div>

            {confirmDeleteId === activeLightboxPhoto.id ? (
              <div
                role="region"
                aria-label="Confirm photo deletion"
                className="flex flex-wrap items-center justify-between gap-sm border-b border-error/30 bg-error-subtle px-base py-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-on-error-subtle">
                    Delete this photo permanently? It will be removed from storage and cannot be restored.
                  </p>
                  {deleteError ? (
                    <p role="alert" className="mt-xs text-[13px] font-medium text-error">
                      {deleteError}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-xs">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={deletingId === activeLightboxPhoto.id}
                    onClick={() => {
                      setConfirmDeleteId(null);
                      setDeleteError(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    isLoading={deletingId === activeLightboxPhoto.id}
                    onClick={() => void handleConfirmDelete(activeLightboxPhoto)}
                  >
                    {deleteError ? "Retry Delete" : "Confirm Delete"}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="flex flex-1 items-center justify-center overflow-auto bg-[#1B1D1A] p-base">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeLightboxPhoto.viewUrl}
                alt={activeLightboxPhoto.originalFilename}
                className="max-h-[65vh] w-auto object-contain"
              />
            </div>

            <div className="flex items-center justify-between gap-base border-t border-outline px-base py-sm">
              <Button
                variant="outline"
                size="sm"
                disabled={lightboxIndex <= 0 || deletingId !== null}
                onClick={() => stepLightbox(-1)}
              >
                Previous
              </Button>
              <span className="text-xs tabular-nums text-on-surface-secondary">
                {lightboxIndex + 1} / {photos.length}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={lightboxIndex >= photos.length - 1 || deletingId !== null}
                onClick={() => stepLightbox(1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
