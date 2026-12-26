import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MemberInvitationsPanel } from "@/components/members/member-invitations-panel";
import { ErrorState } from "@/components/ui";
import { listPendingInvitations } from "@/modules/members/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";
import { getWeddingById } from "@/modules/wedding/service";

export const metadata: Metadata = {
  title: "Member Invitations — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function MemberInvitationsPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  if (workspace.context.role !== "ADMIN") {
    return (
      <ErrorState
        title="Admin access required"
        message="Only wedding Admins can invite family members or manage pending invitations."
      />
    );
  }

  const [wedding, invitations] = await Promise.all([
    getWeddingById(workspace.context.weddingId),
    listPendingInvitations(workspace.context.weddingId),
  ]);

  return (
    <MemberInvitationsPanel initialInvitations={invitations} timeZone={wedding.timeZone} />
  );
}
