import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { WeddingSettingsForm } from "@/components/wedding/wedding-settings-form";
import { getServerWorkspaceContext } from "@/modules/wedding/server";
import { getWeddingById } from "@/modules/wedding/service";

export const metadata: Metadata = {
  title: "Wedding Settings — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function WeddingSettingsPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const wedding = await getWeddingById(workspace.context.weddingId);

  return <WeddingSettingsForm initialWedding={wedding} role={workspace.context.role} />;
}
