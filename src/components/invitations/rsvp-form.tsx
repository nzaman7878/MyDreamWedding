"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge, Button, InputField } from "@/components/ui";
import type { RsvpStatus } from "@/modules/guests/models";

export interface RsvpGuestSnapshot {
  name: string;
  maxGuests: number;
  rsvpStatus: RsvpStatus;
  attendingCount: number | null;
  version: number;
}

const RSVP_BADGE: Record<RsvpStatus, { label: string; variant: "warning" | "success" | "error" }> = {
  PENDING: { label: "Pending", variant: "warning" },
  ATTENDING: { label: "Attending", variant: "success" },
  NOT_ATTENDING: { label: "Not Attending", variant: "error" },
};

interface RsvpErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, string>;
  };
}

export interface RsvpFormProps {
  token: string;
  initialGuest: RsvpGuestSnapshot;
  onCapacityChange?: (maxGuests: number) => void;
}

export function RsvpForm({ token, initialGuest, onCapacityChange }: RsvpFormProps) {
  const [savedGuest, setSavedGuest] = useState<RsvpGuestSnapshot>(initialGuest);
  const [draftStatus, setDraftStatus] = useState<"ATTENDING" | "NOT_ATTENDING">(
    initialGuest.rsvpStatus === "NOT_ATTENDING" ? "NOT_ATTENDING" : "ATTENDING",
  );
  const [draftCount, setDraftCount] = useState<string>(
    initialGuest.rsvpStatus === "ATTENDING" && initialGuest.attendingCount !== null
      ? String(initialGuest.attendingCount)
      : "1",
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [countError, setCountError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const refreshInvitation = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/public/invitations/${encodeURIComponent(token)}`,
        { cache: "no-store" },
      );
      if (!response.ok) return;
      const payload = (await response.json()) as {
        data?: { guest?: RsvpGuestSnapshot };
      };
      if (payload.data?.guest) {
        const latest = payload.data.guest;
        setSavedGuest(latest);
        onCapacityChange?.(latest.maxGuests);
      }
    } catch {
      // Keep current state when background refresh fails; never discard guest draft.
    }
  }, [token, onCapacityChange]);

  useEffect(() => {
    function handleFocus() {
      void refreshInvitation();
    }
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [refreshInvitation]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setCountError(null);
    setSuccessMessage(null);

    let attendingCount = 0;
    if (draftStatus === "ATTENDING") {
      const parsed = Number(draftCount);
      if (!Number.isInteger(parsed) || parsed < 1) {
        setCountError("Enter at least 1 guest attending.");
        return;
      }
      if (parsed > savedGuest.maxGuests) {
        setCountError(
          `Your invitation allows up to ${savedGuest.maxGuests} ${
            savedGuest.maxGuests === 1 ? "guest" : "guests"
          }.`,
        );
        return;
      }
      attendingCount = parsed;
    }

    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/public/invitations/${encodeURIComponent(token)}/rsvp`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: draftStatus,
            attendingCount,
            expectedVersion: savedGuest.version,
          }),
        },
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as RsvpErrorPayload | null;
        const code = payload?.error?.code;
        if (payload?.error?.details?.attendingCount) {
          setCountError(payload.error.details.attendingCount);
        }
        setErrorMessage(
          payload?.error?.message ?? "Unable to save your RSVP right now. Please try again.",
        );
        if (code === "CONFLICT" || code === "PARTY_SIZE_CHANGED") {
          await refreshInvitation();
        }
        return;
      }

      const payload = (await response.json()) as {
        data: {
          status: "ATTENDING" | "NOT_ATTENDING";
          attendingCount: number;
          updatedAt: string;
          version: number;
        };
      };

      setSavedGuest((prev) => ({
        ...prev,
        rsvpStatus: payload.data.status,
        attendingCount: payload.data.attendingCount,
        version: payload.data.version,
      }));
      setSuccessMessage(
        payload.data.status === "ATTENDING"
          ? `Thank you! We look forward to celebrating with ${payload.data.attendingCount} ${
              payload.data.attendingCount === 1 ? "guest" : "guests"
            }.`
          : "Thank you for letting us know. We will miss celebrating with you.",
      );
    } catch {
      setErrorMessage("Unable to reach the server. Your response is still here — please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const badge = RSVP_BADGE[savedGuest.rsvpStatus];
  const hasSavedResponse = savedGuest.rsvpStatus !== "PENDING";

  return (
    <section
      id="reply"
      tabIndex={-1}
      aria-labelledby="invitation-rsvp-heading"
      className="flex flex-col gap-base scroll-mt-lg border-t border-accent pt-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <h2
          id="invitation-rsvp-heading"
          className="font-editorial text-2xl font-medium leading-8 text-on-surface"
        >
          RSVP
        </h2>
        <Badge variant={badge.variant} dot>
          {badge.label}
          {savedGuest.rsvpStatus === "ATTENDING" && savedGuest.attendingCount !== null
            ? ` (${savedGuest.attendingCount})`
            : ""}
        </Badge>
      </div>

      <p className="text-[13px] leading-5 text-on-surface-secondary">
        One response covers your household (up to{" "}
        <span className="font-medium tabular-nums text-on-surface">{savedGuest.maxGuests}</span>{" "}
        {savedGuest.maxGuests === 1 ? "guest" : "guests"}). You can update it anytime.
      </p>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-sm leading-[22px] text-on-error-subtle"
        >
          {errorMessage}
        </div>
      ) : null}

      {successMessage ? (
        <div
          role="status"
          className="rounded-sm border border-success/30 bg-success-subtle px-md py-sm text-sm leading-[22px] text-on-success-subtle"
        >
          {successMessage}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-base">
        <fieldset className="grid grid-cols-1 gap-sm sm:grid-cols-2">
          <legend className="sr-only">Will you attend?</legend>
          <button
            type="button"
            aria-pressed={draftStatus === "ATTENDING"}
            onClick={() => {
              setDraftStatus("ATTENDING");
              setCountError(null);
            }}
            className={`min-h-[44px] cursor-pointer rounded-sm border px-md py-sm text-sm font-medium transition-colors duration-[120ms] ease-out ${
              draftStatus === "ATTENDING"
                ? "border-primary bg-primary-subtle text-primary"
                : "border-outline-strong bg-surface-elevated text-on-surface hover:border-primary"
            }`}
          >
            Joyfully Attending
          </button>
          <button
            type="button"
            aria-pressed={draftStatus === "NOT_ATTENDING"}
            onClick={() => {
              setDraftStatus("NOT_ATTENDING");
              setCountError(null);
            }}
            className={`min-h-[44px] cursor-pointer rounded-sm border px-md py-sm text-sm font-medium transition-colors duration-[120ms] ease-out ${
              draftStatus === "NOT_ATTENDING"
                ? "border-primary bg-primary-subtle text-primary"
                : "border-outline-strong bg-surface-elevated text-on-surface hover:border-primary"
            }`}
          >
            Unable to Attend
          </button>
        </fieldset>

        {draftStatus === "ATTENDING" ? (
          <InputField
            label="Number of guests attending"
            name="attendingCount"
            type="number"
            min={1}
            max={savedGuest.maxGuests}
            required
            hint={`Enter a whole number between 1 and ${savedGuest.maxGuests}.`}
            value={draftCount}
            onChange={(event) => {
              setDraftCount(event.target.value);
              setCountError(null);
            }}
            error={countError ?? undefined}
          />
        ) : null}

        <Button type="submit" isLoading={submitting} className="w-full">
          {submitting ? "Saving RSVP..." : hasSavedResponse ? "Update RSVP" : "Confirm RSVP"}
        </Button>
      </form>
    </section>
  );
}
