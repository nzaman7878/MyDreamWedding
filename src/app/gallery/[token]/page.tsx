import type { Metadata } from "next";
import {
  GuestGalleryUnavailableView,
  GuestGalleryView,
} from "@/components/gallery/guest-gallery-view";
import {
  getPublicGalleryMetadata,
  listPublicGalleryPhotos,
} from "@/modules/gallery/service";
import { ApiError } from "@/server/http/errors";

export const metadata: Metadata = {
  title: "Wedding Gallery — MyDreamWedding",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

export interface GuestGalleryPageProps {
  params: Promise<{ token: string }>;
}

export default async function GuestGalleryPage({ params }: GuestGalleryPageProps) {
  const { token } = await params;

  let loaded: {
    metadata: Awaited<ReturnType<typeof getPublicGalleryMetadata>>;
    photos: Awaited<ReturnType<typeof listPublicGalleryPhotos>>;
  } | null = null;
  let unavailableMessage = "This gallery link is invalid or unavailable.";

  try {
    const [galleryMeta, photoPage] = await Promise.all([
      getPublicGalleryMetadata(token),
      listPublicGalleryPhotos(token, { limit: 24 }),
    ]);
    loaded = { metadata: galleryMeta, photos: photoPage };
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      unavailableMessage = "This gallery is currently unavailable.";
    }
    loaded = null;
  }

  if (!loaded) {
    return <GuestGalleryUnavailableView message={unavailableMessage} />;
  }

  return (
    <GuestGalleryView
      token={token}
      metadata={loaded.metadata}
      initialPhotos={loaded.photos.data}
      initialPagination={loaded.photos.pagination}
    />
  );
}
