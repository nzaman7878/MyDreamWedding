"use client";

import { useEffect, useState } from "react";
import { Button, EmptyState } from "@/components/ui";
import type { PublicGalleryMetadata, PublicGalleryPhotoItem } from "@/modules/gallery/service";
import type { CursorPagination } from "@/server/http/response";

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
