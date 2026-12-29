"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { Badge, Button, EmptyState, SelectField } from "@/components/ui";
import type { PublicGalleryMetadata, PublicGalleryPhotoItem } from "@/modules/gallery/service";
import type { CursorPagination } from "@/server/http/response";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_GUEST_FILES_PER_SELECTION = 10;

interface IssuedGuestUploadAuth {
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

interface GuestUploadQueueItem {
  id: string;
  name: string;
  status: "QUEUED" | "UPLOADING" | "READY" | "FAILED";
  error?: string;
}

export interface GuestGalleryViewProps {
  token: string;
  metadata: PublicGalleryMetadata;
  initialPhotos: PublicGalleryPhotoItem[];
  initialPagination: CursorPagination;
}

interface ErrorPayload {
  error?: { message?: string };
}

export function GuestGalleryUnavailableView({ message }: { message: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-base py-2xl">
      <section className="w-full max-w-md rounded-md border border-outline bg-surface-elevated p-xl text-center">
        <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-accent">
          Private Wedding Gallery
        </p>
        <h1 className="mt-sm font-editorial text-[32px] font-medium leading-[38px] text-on-surface">
          Gallery Unavailable
        </h1>
        <p className="mt-md text-sm leading-[22px] text-on-surface-secondary">{message}</p>
      </section>
    </main>
  );
}

export function GuestGalleryView({
  token,
  metadata,
  initialPhotos,
  initialPagination,
}: GuestGalleryViewProps) {
  const [photos, setPhotos] = useState<PublicGalleryPhotoItem[]>(initialPhotos);
  const [nextCursor, setNextCursor] = useState<string | null>(initialPagination.nextCursor);
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [uploadEventId, setUploadEventId] = useState<string>("");
  const [guestName, setGuestName] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<GuestUploadQueueItem[]>([]);

  const weddingHeading =
    metadata.wedding.title ?? `${metadata.wedding.groomName} & ${metadata.wedding.brideName}`;
  const formattedDate = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${metadata.wedding.weddingDate}T00:00:00.000Z`));
  const activeLightboxPhoto = lightboxIndex !== null ? photos[lightboxIndex] ?? null : null;

  useEffect(() => {
    if (lightboxIndex === null) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setLightboxIndex(null);
      } else if (event.key === "ArrowLeft") {
        setLightboxIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
      } else if (event.key === "ArrowRight") {
        setLightboxIndex((prev) =>
          prev !== null && prev < photos.length - 1 ? prev + 1 : prev,
        );
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxIndex, photos.length]);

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

      const response = await fetch(
        `/api/public/gallery/${encodeURIComponent(token)}/photos?${params.toString()}`,
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setErrorMessage(payload?.error?.message ?? "Unable to load photos right now.");
        return;
      }

      const payload = (await response.json()) as {
        data: PublicGalleryPhotoItem[];
        pagination: CursorPagination;
      };
      if (isLoadMore) {
        setPhotos((prev) => [...prev, ...payload.data]);
      } else {
        setPhotos(payload.data);
        setActiveFilter(filterValue);
        setLightboxIndex(null);
      }
      setNextCursor(payload.pagination.nextCursor);
    } catch {
      setErrorMessage("Unable to load photos right now. Please try again.");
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
    if (selected.length > MAX_GUEST_FILES_PER_SELECTION) {
      setErrorMessage(`Select up to ${MAX_GUEST_FILES_PER_SELECTION} photos at a time.`);
      return;
    }

    const queue: GuestUploadQueueItem[] = selected.map((file, idx) => ({
      id: `${Date.now()}-${idx}`,
      name: file.name,
      status: "QUEUED",
    }));
    setUploadQueue(queue);
    setUploading(true);

    let anyUploaded = false;
    const encodedToken = encodeURIComponent(token);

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
        const issueRes = await fetch(`/api/public/gallery/${encodedToken}/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId: uploadEventId || null,
            originalFilename: file.name,
            contentType: file.type,
            sizeBytes: file.size,
            uploadedByName: guestName.trim() || null,
          }),
        });
        if (!issueRes.ok) {
          const payload = (await issueRes.json().catch(() => null)) as ErrorPayload | null;
          throw new Error(payload?.error?.message ?? "Uploads are unavailable right now");
        }
        const { data: auth } = (await issueRes.json()) as { data: IssuedGuestUploadAuth };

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

        const confirmRes = await fetch(`/api/public/gallery/${encodedToken}/confirm`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ photoId: auth.photoId, fileId: uploaded.fileId }),
        });
        if (!confirmRes.ok) {
          const payload = (await confirmRes.json().catch(() => null)) as ErrorPayload | null;
          throw new Error(payload?.error?.message ?? "Could not confirm uploaded photo");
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

  return (
    <main className="min-h-dvh bg-surface text-on-surface">
      <header className="border-b border-outline bg-surface-elevated px-base py-xl text-center">
        <div className="mx-auto max-w-4xl">
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-accent">
            Private Wedding Gallery
          </p>
          <h1 className="mt-sm font-editorial text-[36px] font-medium leading-[42px] text-on-surface sm:text-[44px] sm:leading-[50px]">
            {weddingHeading}
          </h1>
          <p className="mt-xs text-xs uppercase tracking-[0.14em] tabular-nums text-on-surface-secondary">
            {metadata.wedding.city ? `${formattedDate} · ${metadata.wedding.city}` : formattedDate}
          </p>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl flex-col gap-lg px-base py-lg sm:px-xl sm:py-xl">
        {metadata.guestUploadsEnabled ? (
          <section
            aria-label="Share your wedding photos"
            className="flex flex-col gap-base rounded-md border border-outline bg-surface-elevated p-base sm:p-lg"
          >
            <div>
              <h2 className="font-editorial text-2xl font-medium leading-7 text-on-surface">
                Share Your Photos
              </h2>
              <p className="mt-xs text-sm text-on-surface-secondary">
                Add up to 10 JPEG, PNG, or WebP photographs (10 MiB each) directly to this private wedding album.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-base">
              <div className="flex min-w-[180px] flex-1 flex-col gap-xs">
                <label htmlFor="guest-uploader-name" className="text-sm font-medium text-on-surface">
                  Your name (optional)
                </label>
                <input
                  id="guest-uploader-name"
                  type="text"
                  maxLength={80}
                  placeholder="e.g. Rohan Sharma"
                  value={guestName}
                  onChange={(event) => setGuestName(event.target.value)}
                  className="min-h-[44px] rounded-sm border border-outline bg-surface px-md text-sm text-on-surface placeholder:text-on-surface-secondary/70"
                />
              </div>
              <SelectField
                label="Choose album"
                name="guestUploadEventId"
                placeholder="Wedding Memories (General)"
                options={metadata.events.map((ev) => ({ value: ev.id, label: ev.name }))}
                wrapperClassName="min-w-[180px] flex-1"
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
                {uploading ? "Uploading Photos..." : "Add Photos"}
              </label>
            </div>

            {uploadQueue.length > 0 ? (
              <ul className="divide-y divide-outline border-t border-outline pt-sm text-sm">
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
                          ? "Added"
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
            ) : null}
          </section>
        ) : null}

        {/* Album filters */}
        <nav
          aria-label="Photo albums"
          className="flex flex-wrap justify-center gap-xs border-b border-outline pb-base"
        >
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
          {metadata.events.map((ev) => (
            <Button
              key={ev.id}
              variant={activeFilter === ev.id ? "primary" : "outline"}
              size="sm"
              disabled={loadingList}
              onClick={() => void fetchPhotos(ev.id, null)}
            >
              {ev.name}
            </Button>
          ))}
        </nav>

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-center text-sm text-on-error-subtle"
          >
            {errorMessage}
          </div>
        ) : null}

        {photos.length === 0 ? (
          <EmptyState
            title="No photos in this album yet"
            description="Check back soon as ceremony moments are added to this private collection."
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-xs sm:grid-cols-3 sm:gap-sm md:grid-cols-4">
              {photos.map((photo, index) => (
                <button
                  key={photo.id}
                  type="button"
                  aria-label={`View ${photo.eventName ?? "Wedding Memories"} photo ${index + 1}`}
                  onClick={() => setLightboxIndex(index)}
                  className="group relative aspect-square cursor-pointer overflow-hidden rounded-sm border border-outline bg-surface-muted focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.thumbnailUrl}
                    alt={`${photo.eventName ?? "Wedding Memories"} moment ${index + 1}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                </button>
              ))}
            </div>

            {nextCursor ? (
              <div className="flex justify-center pt-sm">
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
      </div>

      {/* Lightbox */}
      {activeLightboxPhoto && lightboxIndex !== null ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeLightboxPhoto.eventName ?? "Wedding Memories"}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#252824]/90 p-base sm:p-xl"
        >
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-md border border-outline bg-surface-elevated">
            <div className="flex items-center justify-between gap-sm border-b border-outline px-base py-sm">
              <p className="truncate text-sm font-medium text-on-surface">
                {activeLightboxPhoto.eventName ?? "Wedding Memories"}
              </p>
              <Button variant="ghost" size="sm" onClick={() => setLightboxIndex(null)}>
                Close
              </Button>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-[#1B1D1A] p-base">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeLightboxPhoto.viewUrl}
                alt={`${activeLightboxPhoto.eventName ?? "Wedding Memories"} photograph`}
                className="max-h-[68vh] w-auto object-contain"
              />
            </div>

            <div className="flex items-center justify-between gap-base border-t border-outline px-base py-sm">
              <Button
                variant="outline"
                size="sm"
                disabled={lightboxIndex <= 0}
                onClick={() => setLightboxIndex((prev) => (prev !== null ? prev - 1 : null))}
              >
                Previous
              </Button>
              <span className="text-xs tabular-nums text-on-surface-secondary">
                {lightboxIndex + 1} / {photos.length}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={lightboxIndex >= photos.length - 1}
                onClick={() => setLightboxIndex((prev) => (prev !== null ? prev + 1 : null))}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
