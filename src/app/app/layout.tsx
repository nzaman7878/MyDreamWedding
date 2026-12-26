import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { formatWeddingDate } from "@/lib/format";
import { getServerWorkspaceContext } from "@/modules/wedding/server";
import { getWeddingById } from "@/modules/wedding/service";

export const dynamic = "force-dynamic";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const wedding = await getWeddingById(workspace.context.weddingId);
  const weddingTitle = wedding.title ?? `${wedding.groomName} & ${wedding.brideName}`;
  const weddingDateLabel = formatWeddingDate(wedding.weddingDate, wedding.timeZone);

  return (
    <WorkspaceShell
      weddingTitle={weddingTitle}
      weddingDateLabel={weddingDateLabel}
      cityLabel={wedding.location.city}
      userName={workspace.context.user.name}
      userInitials={getInitials(workspace.context.user.name)}
      role={workspace.context.role}
    >
      {children}
    </WorkspaceShell>
  );
}
