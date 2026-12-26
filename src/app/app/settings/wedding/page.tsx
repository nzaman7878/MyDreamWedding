import type { Metadata } from "next";
import Link from "next/link";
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

  return (
    <div className="min-h-dvh bg-surface text-on-surface">
      <header className="border-b border-outline bg-surface-elevated">
        <div className="mx-auto flex h-[64px] max-w-4xl items-center justify-between px-base sm:px-xl">
          <Link
            href="/"
            className="font-editorial text-2xl font-medium leading-8 tracking-tight text-on-surface"
          >
            MyDreamWedding
          </Link>
          <span className="text-[13px] text-on-surface-secondary">
            {wedding.title ?? `${wedding.brideName} & ${wedding.groomName}`}
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-base py-2xl sm:px-xl">
        <WeddingSettingsForm initialWedding={wedding} role={workspace.context.role} />
      </main>
    </div>
  );
}
