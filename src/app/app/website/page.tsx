import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { WebsiteSettingsManager } from "@/components/website/website-settings-manager";
import { getWebsiteSettings, getWeddingWebsitePreview } from "@/modules/website/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";

export const metadata: Metadata = {
  title: "Wedding Website — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function WebsiteSettingsPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const [settings, preview] = await Promise.all([
    getWebsiteSettings(workspace.context.weddingId),
    getWeddingWebsitePreview(workspace.context.weddingId),
  ]);

  return <WebsiteSettingsManager initialSettings={settings} initialPreview={preview} />;
}
