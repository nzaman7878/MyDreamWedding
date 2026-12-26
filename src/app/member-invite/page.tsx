import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { AcceptInvitationPanel } from "@/components/members/accept-invitation-panel";
import { Badge } from "@/components/ui";
import { formatWeddingDate } from "@/lib/format";
import { getServerSession } from "@/modules/auth/server";
import { memberInvitationTokenSchema } from "@/modules/members/schemas";
import { getPublicMemberInvitation } from "@/modules/members/service";
import { getWeddingSummaryForUser } from "@/modules/wedding/service";
import { isApiError } from "@/server/http/errors";

export const metadata: Metadata = {
  title: "Member Invitation — MyDreamWedding",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

export interface MemberInvitePageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

export default async function MemberInvitePage({ searchParams }: MemberInvitePageProps) {
  const params = await searchParams;
  const rawToken = Array.isArray(params.token) ? params.token[0] : params.token;
  const parsed = memberInvitationTokenSchema.safeParse(rawToken);

  let preview = null;
  let errorMessage = "This invitation link is invalid or unavailable.";

  if (parsed.success) {
    try {
      preview = await getPublicMemberInvitation(parsed.data);
    } catch (error) {
      if (isApiError(error)) {
        errorMessage = error.message;
      }
    }
  }

  const session = preview ? await getServerSession() : null;
  const weddingSummary = session ? await getWeddingSummaryForUser(session.user.id) : null;

  return (
    <AuthShell
      imageSrc="/images/auth-signin.jpg"
      imageAlt="Sunlit sandstone palace colonnade in Udaipur with ivory linen curtains"
      panelTitle="Plan together as one family."
      panelDescription="Wedding Admins and Managers share the same calm workspace for ceremonies, guests, vendors, and memories."
    >
      {preview && parsed.success ? (
        <div className="flex flex-col gap-lg">
          <div>
            <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
              Family Organiser Invitation
            </p>
            <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
              {preview.wedding.groomName} &amp; {preview.wedding.brideName}
            </h1>
            <p className="mt-xs text-sm leading-[22px] tabular-nums text-on-surface-secondary">
              {formatWeddingDate(preview.wedding.weddingDate)}
            </p>
          </div>

          <section className="flex flex-col gap-base rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl">
            <div className="flex items-center justify-between gap-base">
              <span className="text-sm text-on-surface-secondary">Invited email</span>
              <span className="text-sm font-medium text-on-surface">{preview.email}</span>
            </div>
            <div className="flex items-center justify-between gap-base border-t border-outline pt-base">
              <span className="text-sm text-on-surface-secondary">Role</span>
              <Badge variant={preview.role === "ADMIN" ? "primary" : "neutral"}>
                {preview.role === "ADMIN" ? "Admin" : "Manager"}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-base border-t border-outline pt-base">
              <span className="text-sm text-on-surface-secondary">Valid until</span>
              <span className="text-sm tabular-nums text-on-surface">
                {formatWeddingDate(preview.expiresAt)}
              </span>
            </div>

            <AcceptInvitationPanel
              token={parsed.data}
              invitedEmail={preview.email}
              requiresLogin={preview.requiresLogin}
              currentUserEmail={session?.user.email ?? null}
              hasExistingWedding={weddingSummary?.wedding !== null && weddingSummary !== null}
            />
          </section>

          <Link href="/" className="text-center text-sm font-medium text-primary hover:underline">
            Learn about MyDreamWedding
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-lg">
          <div>
            <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
              Invitation unavailable
            </h1>
            <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">{errorMessage}</p>
          </div>
          <div className="rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl">
            <Link
              href="/login"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
            >
              Go to Sign In
            </Link>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
