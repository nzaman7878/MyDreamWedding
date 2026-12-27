"use client";

import { useState } from "react";
import { Badge } from "@/components/ui";
import { formatWeddingDate, formatWeddingTime } from "@/lib/format";
import type { RsvpStatus } from "@/modules/guests/models";
import type { PublicInvitationData } from "@/modules/invitations/service";
import { RsvpForm } from "./rsvp-form";

const RSVP_BADGE: Record<RsvpStatus, { label: string; variant: "warning" | "success" | "error" }> = {
  PENDING: { label: "Pending", variant: "warning" },
  ATTENDING: { label: "Attending", variant: "success" },
  NOT_ATTENDING: { label: "Not Attending", variant: "error" },
};

export interface InvitationViewProps {
  invitation: PublicInvitationData;
  token?: string;
}

export function InvitationView({ invitation, token }: InvitationViewProps) {
  const { guest, wedding, events } = invitation;
  const [currentMaxGuests, setCurrentMaxGuests] = useState(guest.maxGuests);
  const rsvpBadge = RSVP_BADGE[guest.rsvpStatus];
  const weddingDateLabel = formatWeddingDate(wedding.weddingDate, wedding.timeZone);
  const capacityLabel =
    currentMaxGuests === 1
      ? "Reserved for 1 guest"
      : `Reserved for up to ${currentMaxGuests} guests`;

  return (
    <main className="min-h-dvh bg-surface px-base py-xl sm:px-lg sm:py-3xl">
      <article className="mx-auto flex w-full max-w-[540px] flex-col overflow-hidden rounded-md border border-outline bg-surface-elevated">
        <div className="relative h-56 w-full overflow-hidden border-b border-outline bg-surface-muted sm:h-64">
          {/* Local decorative asset; custom cover uploads ship in Phase 30. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/hero-udaipur-wedding.jpg"
            alt="Udaipur palace courtyard prepared for a wedding celebration"
            className="h-full w-full object-cover object-center"
          />
        </div>

        <div className="flex flex-col gap-xl px-lg py-xl sm:px-2xl sm:py-2xl">
          <header className="flex flex-col items-center gap-sm text-center">
            <p className="text-xs font-medium uppercase leading-4 tracking-[0.18em] text-accent">
              You Are Invited
            </p>
            <h1 className="font-editorial text-[38px] font-medium leading-[44px] text-on-surface sm:text-[44px] sm:leading-[50px]">
              {wedding.groomName} &amp; {wedding.brideName}
            </h1>
            {wedding.title ? (
              <p className="font-editorial text-lg italic leading-7 text-on-surface-secondary">
                {wedding.title}
              </p>
            ) : null}
            <div className="my-xs h-px w-12 bg-accent" aria-hidden="true" />
            <p className="text-sm font-medium tabular-nums text-on-surface">{weddingDateLabel}</p>
            {wedding.location ? (
              <p className="text-sm leading-[22px] text-on-surface-secondary">{wedding.location}</p>
            ) : null}
          </header>

          <section
            aria-label="Guest invitation details"
            className="flex flex-col gap-sm rounded-md border border-outline bg-surface p-base text-center"
          >
            <p className="text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
              Dear Guest
            </p>
            <p className="font-editorial text-[26px] font-medium leading-[32px] text-on-surface">
              {guest.name}
            </p>
            <p className="text-sm tabular-nums text-on-surface-secondary">{capacityLabel}</p>
          </section>

          <section aria-labelledby="invitation-events-heading" className="flex flex-col gap-base">
            <div className="border-b border-outline pb-sm">
              <h2
                id="invitation-events-heading"
                className="font-editorial text-2xl font-medium leading-8 text-on-surface"
              >
                Your Celebrations
              </h2>
              <p className="text-[13px] text-on-surface-secondary">
                All event times are shown in {wedding.timeZone}.
              </p>
            </div>

            {events.length === 0 ? (
              <p className="rounded-sm border border-outline bg-surface px-base py-md text-sm leading-[22px] text-on-surface-secondary">
                Event details will be shared shortly.
              </p>
            ) : (
              <ol className="flex flex-col gap-base">
                {events.map((event, index) => {
                  const eventDate = formatWeddingDate(event.startsAt, wedding.timeZone);
                  const startTime = formatWeddingTime(event.startsAt, wedding.timeZone);
                  const endTime = event.endsAt
                    ? formatWeddingTime(event.endsAt, wedding.timeZone)
                    : null;

                  return (
                    <li
                      key={`${event.name}-${event.startsAt}-${index}`}
                      className="flex flex-col gap-xs rounded-md border border-outline bg-surface p-base"
                    >
                      <h3 className="font-editorial text-[22px] font-medium leading-7 text-on-surface">
                        {event.name}
                      </h3>
                      <p className="text-sm font-medium tabular-nums text-primary">
                        {eventDate} · {startTime}
                        {endTime ? ` – ${endTime}` : ""}
                      </p>
                      {event.venueName || event.address ? (
                        <p className="text-sm leading-[22px] text-on-surface-secondary">
                          {[event.venueName, event.address].filter(Boolean).join(", ")}
                        </p>
                      ) : null}
                      {event.dressCode ? (
                        <p className="text-[13px] leading-5 text-on-surface-secondary">
                          <span className="font-medium text-on-surface">Dress code:</span>{" "}
                          {event.dressCode}
                        </p>
                      ) : null}
                      {event.description ? (
                        <p className="pt-xs text-sm leading-[22px] text-on-surface-secondary">
                          {event.description}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {token ? (
            <RsvpForm
              token={token}
              initialGuest={guest}
              onCapacityChange={(nextMax) => setCurrentMaxGuests(nextMax)}
            />
          ) : (
            <section
              aria-labelledby="invitation-rsvp-heading"
              className="flex flex-col items-center gap-sm rounded-md border border-outline bg-surface p-base text-center"
            >
              <h2
                id="invitation-rsvp-heading"
                className="text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary"
              >
                RSVP Status
              </h2>
              <Badge variant={rsvpBadge.variant} dot>
                {rsvpBadge.label}
                {guest.rsvpStatus === "ATTENDING" && guest.attendingCount !== null
                  ? ` (${guest.attendingCount})`
                  : ""}
              </Badge>
            </section>
          )}
        </div>

        <footer className="border-t border-outline bg-surface px-lg py-base text-center">
          <p className="text-xs leading-4 text-on-surface-secondary">
            Private wedding invitation · Hosted on MyDreamWedding
          </p>
        </footer>
      </article>
    </main>
  );
}

export interface InvitationUnavailableViewProps {
  message?: string;
}

export function InvitationUnavailableView({
  message = "This invitation link is invalid or unavailable.",
}: InvitationUnavailableViewProps) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-base py-xl sm:px-lg">
      <section className="flex w-full max-w-[460px] flex-col items-center gap-base rounded-md border border-outline bg-surface-elevated p-xl text-center sm:p-2xl">
        <p className="text-xs font-medium uppercase leading-4 tracking-[0.18em] text-accent">
          MyDreamWedding
        </p>
        <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface">
          Invitation unavailable
        </h1>
        <p className="text-sm leading-[22px] text-on-surface-secondary">{message}</p>
        <p className="text-[13px] leading-5 text-on-surface-secondary">
          Please contact the wedding family if you believe you received this link in error.
        </p>
      </section>
    </main>
  );
}
