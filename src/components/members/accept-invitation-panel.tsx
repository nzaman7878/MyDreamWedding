"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { buildAuthHref } from "@/lib/safe-redirect";

interface ErrorPayload {
  error?: {
    message?: string;
  };
}

export interface AcceptInvitationPanelProps {
  token: string;
  invitedEmail: string;
  requiresLogin: boolean;
  currentUserEmail: string | null;
  hasExistingWedding: boolean;
}

export function AcceptInvitationPanel({
  token,
  invitedEmail,
  requiresLogin,
  currentUserEmail,
  hasExistingWedding,
}: AcceptInvitationPanelProps) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const nextPath = `/member-invite?token=${encodeURIComponent(token)}`;
  const emailMatches =
    currentUserEmail !== null &&
    currentUserEmail.trim().toLowerCase() === invitedEmail.trim().toLowerCase();

  async function handleAccept() {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const response = await fetch(`/api/member-invitations/${encodeURIComponent(token)}/accept`, {
        method: "POST",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setErrorMessage(payload?.error?.message ?? "Unable to accept this invitation.");
        return;
      }

      router.push("/app");
      router.refresh();
    } catch {
      setErrorMessage("Unable to reach the server. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSwitchAccount() {
    setSwitchingAccount(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push(buildAuthHref("/login", nextPath));
      router.refresh();
    }
  }

  if (currentUserEmail === null) {
    const primaryHref = buildAuthHref(requiresLogin ? "/login" : "/signup", nextPath);
    const secondaryHref = buildAuthHref(requiresLogin ? "/signup" : "/login", nextPath);

    return (
      <div className="flex flex-col gap-sm pt-sm">
        <Link
          href={primaryHref}
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
        >
          {requiresLogin ? "Sign In to Accept Invitation" : "Create Account to Accept"}
        </Link>
        <Link
          href={secondaryHref}
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-sm border border-outline-strong bg-surface-elevated px-lg py-md text-sm font-medium text-on-surface transition-colors duration-[120ms] ease-out hover:border-primary"
        >
          {requiresLogin ? "Create a New Account" : "Sign In Instead"}
        </Link>
      </div>
    );
  }

  if (!emailMatches) {
    return (
      <div className="flex flex-col gap-base border-t border-outline pt-base">
        <p
          role="alert"
          className="rounded-sm border border-warning/30 bg-warning-subtle px-md py-sm text-sm leading-[22px] text-on-warning-subtle"
        >
          You are signed in as <span className="font-medium">{currentUserEmail}</span>, but this
          invitation was sent to <span className="font-medium">{invitedEmail}</span>.
        </p>
        <Button
          variant="outline"
          isLoading={switchingAccount}
          onClick={handleSwitchAccount}
          className="w-full"
        >
          {switchingAccount ? "Signing Out..." : "Sign Out & Switch Account"}
        </Button>
      </div>
    );
  }

  if (hasExistingWedding) {
    return (
      <div className="flex flex-col gap-base border-t border-outline pt-base">
        <p
          role="alert"
          className="rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-sm leading-[22px] text-on-error-subtle"
        >
          Your account already belongs to a wedding workspace. Each account can belong to only one
          wedding in V1.
        </p>
        <Link
          href="/app"
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-sm border border-outline-strong bg-surface-elevated px-lg py-md text-sm font-medium text-on-surface hover:border-primary"
        >
          Return to Your Workspace
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-sm pt-sm">
      {errorMessage ? (
        <div
          role="alert"
          className="rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-sm leading-[22px] text-on-error-subtle"
        >
          {errorMessage}
        </div>
      ) : null}
      <Button isLoading={submitting} onClick={handleAccept} className="w-full">
        {submitting ? "Joining Workspace..." : "Accept Invitation"}
      </Button>
    </div>
  );
}
