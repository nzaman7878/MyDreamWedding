import { Monogram } from "@/components/ui/monogram";
import { Pavilion } from "@/components/ui/pavilion";
import { timeZoneLabel, formatWeddingDate, formatWeddingTime } from "@/lib/format";
import type { PublicWeddingWebsiteData } from "@/modules/website/service";

export interface PublicWebsiteViewProps {
  website: PublicWeddingWebsiteData;
}

function LivestreamSection({
  livestream,
  title,
}: {
  livestream: PublicWeddingWebsiteData["livestream"];
  title: string;
}) {
  if (!livestream.enabled || !livestream.embedUrl) return null;

  return (
    <section aria-labelledby="livestream-heading" className="flex flex-col gap-base">
      <div className="flex flex-wrap items-baseline justify-between gap-sm border-b border-outline pb-sm">
        <h2
          id="livestream-heading"
          className="font-editorial text-3xl font-medium leading-9 text-on-surface"
        >
          Watch Live
        </h2>
        {livestream.youtubeUrl ? (
          <a
            href={livestream.youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-primary hover:underline"
          >
            Open on YouTube
          </a>
        ) : null}
      </div>
      <div className="aspect-video w-full overflow-hidden rounded-md border border-outline bg-surface-muted">
        <iframe
          src={livestream.embedUrl}
          title={`${title} livestream`}
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation"
        />
      </div>
    </section>
  );
}

function EventScheduleList({
  events,
  timeZone,
  variant,
}: {
  events: PublicWeddingWebsiteData["events"];
  timeZone: string;
  variant: "classic" | "minimal" | "modern";
}) {
  if (events.length === 0) {
    return (
      <p className="rounded-sm border border-outline bg-surface px-base py-md text-center text-sm leading-[22px] text-on-surface-secondary">
        Celebration schedule details will be shared shortly.
      </p>
    );
  }

  if (variant === "modern") {
    return (
      <ol className="grid grid-cols-1 gap-base md:grid-cols-2">
        {events.map((event, index) => {
          const dateLabel = formatWeddingDate(event.startsAt, timeZone);
          const startLabel = formatWeddingTime(event.startsAt, timeZone);
          const endLabel = event.endsAt ? formatWeddingTime(event.endsAt, timeZone) : null;
          return (
            <li
              key={`${event.name}-${event.startsAt}-${index}`}
              className="flex flex-col gap-xs overflow-hidden border-l-2 border-accent py-sm pl-lg"
            >
              {event.coverImageUrl ? (
                <div className="mb-sm h-40 w-full overflow-hidden rounded-sm border border-outline bg-surface-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={event.coverImageUrl}
                    alt={`${event.name} cover`}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : null}
              <p className="text-xs font-medium uppercase leading-4 tracking-[0.08em] tabular-nums text-primary">
                {dateLabel}
              </p>
              <h3 className="font-editorial text-3xl font-semibold leading-8 text-on-surface">
                {event.name}
              </h3>
              <p className="text-sm font-medium tabular-nums text-primary">
                {startLabel}
                {endLabel ? ` – ${endLabel}` : ""}
              </p>
              {event.venueName || event.address ? (
                <p className="text-sm leading-[22px] text-on-surface-secondary">
                  {[event.venueName, event.address].filter(Boolean).join(", ")}
                </p>
              ) : null}
              {event.dressCode ? (
                <p className="text-[13px] leading-5 text-on-surface-secondary">
                  <span className="font-medium text-on-surface">Dress code:</span> {event.dressCode}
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
    );
  }

  if (variant === "minimal") {
    return (
      <ol className="divide-y divide-outline border-y border-outline">
        {events.map((event, index) => {
          const dateLabel = formatWeddingDate(event.startsAt, timeZone);
          const startLabel = formatWeddingTime(event.startsAt, timeZone);
          const endLabel = event.endsAt ? formatWeddingTime(event.endsAt, timeZone) : null;
          return (
            <li
              key={`${event.name}-${event.startsAt}-${index}`}
              className="grid grid-cols-1 gap-sm py-lg sm:grid-cols-12"
            >
              <div className="sm:col-span-4">
                <p className="text-sm font-medium tabular-nums text-on-surface">{dateLabel}</p>
                <p className="text-[13px] tabular-nums text-on-surface-secondary">
                  {startLabel}
                  {endLabel ? ` – ${endLabel}` : ""}
                </p>
              </div>
              <div className="flex flex-col gap-xs sm:col-span-8">
                {event.coverImageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={event.coverImageUrl} alt={`${event.name} cover`}
                    loading="lazy" className="mb-base aspect-[2/1] w-full object-cover" />
                )}
                <h3 className="font-editorial text-2xl font-medium leading-7 text-on-surface">
                  {event.name}
                </h3>
                {event.venueName || event.address ? (
                  <p className="text-sm leading-[22px] text-on-surface-secondary">
                    {[event.venueName, event.address].filter(Boolean).join(", ")}
                  </p>
                ) : null}
                {event.dressCode ? (
                  <p className="text-[13px] text-on-surface-secondary">
                    Dress code: <span className="text-on-surface">{event.dressCode}</span>
                  </p>
                ) : null}
                {event.description ? (
                  <p className="text-sm leading-[22px] text-on-surface-secondary">
                    {event.description}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol className="flex flex-col">
      {events.map((event, index) => {
        const dateLabel = formatWeddingDate(event.startsAt, timeZone);
        const startLabel = formatWeddingTime(event.startsAt, timeZone);
        const endLabel = event.endsAt ? formatWeddingTime(event.endsAt, timeZone) : null;
        return (
          <li
            key={`${event.name}-${event.startsAt}-${index}`}
            className="flex flex-col items-center gap-xs border-t border-accent/50 py-lg text-center"
          >
            {event.coverImageUrl ? (
              <div className="mb-sm h-44 w-full max-w-lg overflow-hidden rounded-sm border border-outline bg-surface-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={event.coverImageUrl}
                  alt={`${event.name} cover`}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : null}
            <h3 className="font-editorial text-[26px] font-medium leading-8 text-on-surface">
              {event.name}
            </h3>
            <div className="h-px w-8 bg-accent" aria-hidden="true" />
            <p className="text-sm font-medium tabular-nums text-primary">
              {dateLabel} · {startLabel}
              {endLabel ? ` – ${endLabel}` : ""}
            </p>
            {event.venueName || event.address ? (
              <p className="text-sm leading-[22px] text-on-surface-secondary">
                {[event.venueName, event.address].filter(Boolean).join(", ")}
              </p>
            ) : null}
            {event.dressCode ? (
              <p className="text-[13px] text-on-surface-secondary">
                Dress code: <span className="font-medium text-on-surface">{event.dressCode}</span>
              </p>
            ) : null}
            {event.description ? (
              <p className="max-w-lg pt-xs text-sm leading-[22px] text-on-surface-secondary">
                {event.description}
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function ClassicWeddingTheme({ website }: PublicWebsiteViewProps) {
  const dateLabel = formatWeddingDate(website.weddingDate, website.timeZone);
  const message = website.welcomeMessage ?? website.description;

  return (
    <div data-theme="CLASSIC" className="min-h-dvh bg-surface px-lg py-xl [overflow-wrap:anywhere] sm:py-14">
      <article className="mx-auto flex w-full max-w-3xl flex-col">
        <div className="mx-auto h-56 w-full max-w-[34rem] overflow-hidden rounded-t-[50%_65%] border border-accent p-sm sm:h-80">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={website.coverImageUrl ?? "/images/hero-udaipur-wedding.jpg"}
            alt={`${website.groomName} and ${website.brideName} wedding celebration`}
            className="h-full w-full rounded-t-[50%_65%] object-cover object-center"
          />
        </div>
        <div className="flex flex-col gap-xl py-xl sm:px-xl">
          <header className="flex flex-col items-center gap-sm text-center">
            <Monogram brideName={website.brideName} groomName={website.groomName} />
            <h1 className="font-editorial text-[42px] font-medium leading-[48px] text-on-surface sm:text-[54px] sm:leading-[60px]">
              {website.title}
            </h1>
            <div className="my-xs h-px w-16 bg-accent" aria-hidden="true" />
            <p className="text-sm font-medium lining-nums tabular-nums text-on-surface">
              {dateLabel}
            </p>
            {website.location ? (
              <p className="text-sm leading-[22px] text-on-surface-secondary">{website.location}</p>
            ) : null}
            {message ? (
              <p className="mt-sm max-w-xl font-editorial text-xl italic leading-8 text-on-surface-secondary">
                {message}
              </p>
            ) : null}
          </header>

          <section aria-labelledby="classic-events-heading" className="flex flex-col gap-lg">
            <div className="text-center">
              <h2
                id="classic-events-heading"
                className="font-editorial text-3xl font-medium leading-9 text-on-surface"
              >
                Order of Celebrations
              </h2>
              <p className="mt-xs text-[13px] text-on-surface-secondary">
                All times in {timeZoneLabel(website.timeZone)}
              </p>
            </div>
            <EventScheduleList events={website.events} timeZone={website.timeZone} variant="classic" />
          </section>
          <LivestreamSection livestream={website.livestream} title={website.title} />
        </div>
        <Pavilion className="mx-auto w-48 text-accent" />
        <footer className="border-t border-accent bg-surface px-lg py-base text-center text-xs text-on-surface-secondary">
          {website.groomName} &amp; {website.brideName} · Hosted on MyDreamWedding
        </footer>
      </article>
    </div>
  );
}

function MinimalWeddingTheme({ website }: PublicWebsiteViewProps) {
  const dateLabel = formatWeddingDate(website.weddingDate, website.timeZone);
  const message = website.welcomeMessage ?? website.description;

  return (
    <div data-theme="MINIMAL" className="[overflow-wrap:anywhere] min-h-dvh bg-surface-elevated px-base py-2xl sm:px-xl sm:py-4xl">
      <article className="mx-auto flex w-full max-w-4xl flex-col gap-xl md:gap-3xl">
        <header className="grid grid-cols-1 gap-xl border-b border-outline pb-2xl md:grid-cols-12 md:items-end">
          <div className="flex flex-col gap-sm md:col-span-7">
            <p className="text-xs font-medium uppercase leading-4 tracking-[0.16em] text-on-surface-secondary">
              {dateLabel}
              {website.location ? ` · ${website.location}` : ""}
            </p>
            <h1 className="font-editorial text-[44px] font-medium leading-[48px] tracking-tight text-on-surface sm:text-[60px] sm:leading-[64px]">
              {website.title}
            </h1>
          </div>
          {message ? (
            <p className="text-sm leading-[24px] text-on-surface-secondary md:col-span-5">
              {message}
            </p>
          ) : null}
        </header>

        <div className="aspect-[16/9] w-full overflow-hidden bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={website.coverImageUrl ?? "/images/hero-udaipur-wedding.jpg"}
            alt={`${website.groomName} and ${website.brideName} wedding venue`}
            className="h-full w-full object-cover object-center"
          />
        </div>

        <section aria-labelledby="minimal-events-heading" className="flex flex-col gap-lg">
          <div className="flex flex-wrap items-baseline justify-between gap-sm">
            <h2
              id="minimal-events-heading"
              className="text-xs font-semibold uppercase leading-4 tracking-[0.16em] text-on-surface"
            >
              Schedule
            </h2>
            <p className="text-xs text-on-surface-secondary">All times in {timeZoneLabel(website.timeZone)}</p>
          </div>
          <EventScheduleList events={website.events} timeZone={website.timeZone} variant="minimal" />
        </section>

        <LivestreamSection livestream={website.livestream} title={website.title} />

        <footer className="border-t border-outline pt-lg text-xs text-on-surface-secondary">
          {website.groomName} &amp; {website.brideName} · MyDreamWedding
        </footer>
      </article>
    </div>
  );
}

function ModernWeddingTheme({ website }: PublicWebsiteViewProps) {
  const dateLabel = formatWeddingDate(website.weddingDate, website.timeZone);
  const message = website.welcomeMessage ?? website.description;

  return (
    <div data-theme="MODERN" className="[overflow-wrap:anywhere] min-h-dvh bg-surface">
      <header className="grid grid-cols-1 border-b border-outline lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-xl bg-primary px-lg py-2xl text-on-primary sm:px-2xl sm:py-3xl lg:col-span-5">
          <Pavilion className="w-36 text-accent" />
          <div className="flex flex-col gap-sm">
            <h1 className="font-editorial text-[44px] font-medium leading-[48px] text-on-primary sm:text-[56px] sm:leading-[60px]">
              {website.title}
            </h1>
            <p className="text-sm font-medium lining-nums tabular-nums text-on-primary/90">
              {dateLabel}
              {website.location ? ` · ${website.location}` : ""}
            </p>
          </div>
          {message ? (
            <p className="text-sm leading-[22px] text-on-primary/85">{message}</p>
          ) : (
            <div className="h-px w-12 bg-accent" aria-hidden="true" />
          )}
        </div>
        <div className="h-72 w-full overflow-hidden bg-surface-muted lg:col-span-7 lg:h-auto lg:min-h-[460px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={website.coverImageUrl ?? "/images/hero-udaipur-wedding.jpg"}
            alt={`${website.groomName} and ${website.brideName} wedding celebration`}
            className="h-full w-full object-cover object-center"
          />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-col gap-2xl px-base py-2xl sm:px-xl sm:py-3xl">
        <section aria-labelledby="modern-events-heading" className="flex flex-col gap-lg">
          <div className="flex flex-wrap items-end justify-between gap-sm border-b border-outline pb-sm">
            <h2
              id="modern-events-heading"
              className="font-editorial text-3xl font-medium leading-9 text-on-surface"
            >
              Celebrations
            </h2>
            <p className="text-[13px] text-on-surface-secondary">
              All times in {timeZoneLabel(website.timeZone)}
            </p>
          </div>
          <EventScheduleList events={website.events} timeZone={website.timeZone} variant="modern" />
        </section>

        <LivestreamSection livestream={website.livestream} title={website.title} />

        <footer className="border-t border-outline pt-lg text-center text-xs text-on-surface-secondary">
          {website.groomName} &amp; {website.brideName} · Hosted on MyDreamWedding
        </footer>
      </main>
    </div>
  );
}

export function PublicWebsiteView({ website }: PublicWebsiteViewProps) {
  if (website.theme === "MINIMAL") {
    return <MinimalWeddingTheme website={website} />;
  }
  if (website.theme === "MODERN") {
    return <ModernWeddingTheme website={website} />;
  }
  return <ClassicWeddingTheme website={website} />;
}
