import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PhotosManager } from "@/components/photos/photos-manager";
import { listEvents } from "@/modules/events/service";
import { listReadyPhotos } from "@/modules/photos/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";

export const metadata: Metadata = {
  title: "Photos — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function PhotosPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const [events, photoList] = await Promise.all([
    listEvents(workspace.context.weddingId, { includeArchived: true }),
    listReadyPhotos(workspace.context.weddingId, { limit: 24 }),
  ]);

  return (
    <PhotosManager
      initialPhotos={photoList.data}
      initialPagination={photoList.pagination}
      events={events.map((e) => ({
        id: e.id,
        name: e.name,
        archived: e.archivedAt !== null,
      }))}
    />
  );
}
