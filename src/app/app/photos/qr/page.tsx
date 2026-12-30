import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GalleryQrManager } from "@/components/photos/gallery-qr-manager";
import { formatWeddingDate } from "@/lib/format";
import { getGallerySettings } from "@/modules/gallery/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";
import { getWeddingById } from "@/modules/wedding/service";

export const metadata: Metadata = {
  title: "Guest Gallery & QR — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function GalleryQrPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const [wedding, settings] = await Promise.all([
    getWeddingById(workspace.context.weddingId),
    getGallerySettings(workspace.context.weddingId),
  ]);
  const weddingTitle = wedding.title ?? `${wedding.groomName} & ${wedding.brideName}`;

  return (
    <GalleryQrManager
      weddingTitle={weddingTitle}
      couple={{ brideName: wedding.brideName, groomName: wedding.groomName }}
      weddingDateLabel={formatWeddingDate(wedding.weddingDate, wedding.timeZone)}
      cityLabel={wedding.location.city}
      initialSettings={settings}
    />
  );
}
