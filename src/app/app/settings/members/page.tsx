import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MemberInvitationsPanel } from "@/components/members/member-invitations-panel";
import { MemberRosterPanel } from "@/components/members/member-roster-panel";
import { listPendingInvitations, listWeddingMembers } from "@/modules/members/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";
import { getWeddingById } from "@/modules/wedding/service";

export const metadata: Metadata = {
  title: "Wedding Members — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function WeddingMembersPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const isAdmin = workspace.context.role === "ADMIN";
  const [wedding, members, invitations] = await Promise.all([
    getWeddingById(workspace.context.weddingId),
    listWeddingMembers(workspace.context.weddingId),
    isAdmin ? listPendingInvitations(workspace.context.weddingId) : Promise.resolve([]),
  ]);

  return (
    <div className="flex flex-col gap-2xl">
      <MemberRosterPanel
        initialMembers={members}
        currentMembershipId={workspace.context.membershipId}
        currentRole={workspace.context.role}
        timeZone={wedding.timeZone}
      />
      {isAdmin ? (
        <MemberInvitationsPanel
          initialInvitations={invitations}
          timeZone={wedding.timeZone}
          embedded
        />
      ) : null}
    </div>
  );
}
