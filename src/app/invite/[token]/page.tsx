import type { Metadata } from "next";
import {
  InvitationUnavailableView,
  InvitationView,
} from "@/components/invitations/invitation-view";
import {
  UNAVAILABLE_INVITATION_MESSAGE,
  getPublicGuestInvitation,
} from "@/modules/invitations/service";

export const metadata: Metadata = {
  title: "Wedding Invitation — MyDreamWedding",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

export interface GuestInvitePageProps {
  params: Promise<{ token: string }>;
}

export default async function GuestInvitePage({ params }: GuestInvitePageProps) {
  const { token } = await params;

  let invitation = null;
  try {
    invitation = await getPublicGuestInvitation(token);
  } catch {
    invitation = null;
  }

  if (!invitation) {
    return <InvitationUnavailableView message={UNAVAILABLE_INVITATION_MESSAGE} />;
  }

  return <InvitationView invitation={invitation} token={token} />;
}
