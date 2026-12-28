import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LivestreamSettingsManager } from "@/components/livestream/livestream-settings-manager";
import { getLivestreamSettings } from "@/modules/livestream/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";

export const metadata: Metadata = {
  title: "Livestream — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function LivestreamSettingsPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const settings = await getLivestreamSettings(workspace.context.weddingId);
  return <LivestreamSettingsManager initialSettings={settings} />;
}
