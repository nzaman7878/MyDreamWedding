import Image from "next/image";
import Link from "next/link";
import { LandingHeader } from "@/components/marketing/landing-header";
import { Badge } from "@/components/ui";
import { formatINR } from "@/lib/format";

const metrics = [
  ["Events", "6"],
  ["Tasks completed", "32 / 48"],
  ["Guests invited", "186"],
  ["Expenses", formatINR(124500000)],
];

const events = [
  ["12", "Mehendi", "11:00 am"],
  ["13", "Sangeet", "7:00 pm"],
  ["14", "Wedding ceremony", "10:00 am"],
];

const steps = [
  ["Create your wedding", "Add your dates and celebrations."],
  ["Bring family in", "Share tasks and track expenses."],
  ["Invite your guests", "Send personal links and collect RSVPs."],
];

function StartPlanning() {
  return (
    <Link
      href="/signup"
      className="inline-flex min-h-12 items-center justify-center gap-base rounded-sm bg-primary px-lg text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover"
    >
      Start Planning <span aria-hidden="true" className="text-lg">→</span>
    </Link>
  );
}

function WorkspacePreview() {
  return (
    <section id="preview" aria-label="Workspace preview" className="scroll-mt-24 overflow-hidden rounded-md border border-outline bg-surface-elevated">
      <div className="flex items-center gap-md border-b border-outline bg-surface-muted/60 px-base py-md text-xs font-medium text-on-surface-secondary">
        <span aria-hidden="true" className="flex gap-1.5">
          <span className="size-2 rounded-full bg-primary" />
          <span className="size-2 rounded-full bg-accent" />
          <span className="size-2 rounded-full bg-olive" />
        </span>
        Workspace preview
        <span className="ml-auto hidden sm:inline">Private to your family</span>
      </div>
      <div className="p-base sm:p-xl">
        <div className="flex flex-wrap items-center justify-between gap-md">
          <div>
            <h2 className="font-editorial text-3xl font-semibold tracking-tight sm:text-4xl">Aarav &amp; Meera</h2>
            <p className="mt-xs text-sm tabular-nums text-on-surface-secondary">14 February 2027 · Udaipur</p>
          </div>
          <Badge variant="primary">42 days to go</Badge>
        </div>
        <dl className="my-lg grid grid-cols-2 gap-sm tabular-nums sm:gap-base md:grid-cols-4">
          {metrics.map(([label, value]) => (
            <div key={label} className="rounded-default border border-outline bg-surface p-md sm:p-base">
              <dt className="text-xs font-medium text-on-surface-secondary">{label}</dt>
              <dd className="mt-sm text-base font-semibold tracking-tight sm:text-2xl">{value}</dd>
              {label === "Tasks completed" && (
                <div aria-hidden="true" className="mt-sm h-1 overflow-hidden rounded-full bg-surface-muted">
                  <div className="h-full w-2/3 bg-primary" />
                </div>
              )}
            </div>
          ))}
        </dl>
        <div className="grid gap-lg md:grid-cols-2">
          <div>
            <h3 className="mb-sm text-sm font-semibold">Upcoming celebrations</h3>
            <ul className="divide-y divide-outline">
              {events.map(([day, name, time]) => (
                <li key={day} className="flex items-center gap-md py-sm text-sm tabular-nums">
                  <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-sm bg-primary-subtle font-semibold text-primary">
                    <span className="text-[10px] uppercase">Feb</span>{day}
                  </span>
                  {name}
                  <span className="ml-auto whitespace-nowrap text-xs text-on-surface-secondary">{time}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-default border border-outline bg-surface p-base">
            <h3 className="mb-sm text-sm font-semibold">Family checklist</h3>
            <ul className="divide-y divide-outline text-sm">
              {["Confirm the photographer", "Choose the Sangeet playlist", "Send invitations"].map((task, index) => (
                <li key={task} className="flex items-center gap-md py-base">
                  <span aria-hidden="true" className="size-4 rounded-[4px] border border-outline-strong bg-surface-elevated text-center text-xs text-success">
                    {index === 2 && "✓"}
                  </span>
                  {index === 2 ? <s className="text-on-surface-secondary">{task}</s> : task}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <div id="top" className="flex min-h-dvh flex-col bg-surface text-on-surface">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-base focus:top-base focus:z-50 focus:rounded-sm focus:bg-primary focus:px-base focus:py-sm focus:text-sm focus:font-medium focus:text-on-primary"
      >
        Skip to main content
      </a>

      <LandingHeader />

      <main id="main-content" className="flex-1">
        <section className="mx-auto flex max-w-6xl flex-col items-center px-base py-12 text-center sm:py-16 lg:py-20">
          <p className="inline-flex items-center gap-sm rounded-full bg-primary-subtle px-md py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
            Wedding workspace
          </p>
          <h1 className="mt-lg font-editorial text-[clamp(2.75rem,7vw,5.25rem)] font-semibold leading-[1.02] tracking-[-0.04em] text-balance">
            Plan your entire wedding.{" "}
            <em className="block font-medium text-primary">Together.</em>
          </h1>
          <p className="mt-5 max-w-[26rem] text-base leading-7 text-pretty text-on-surface-secondary sm:text-lg">
            One shared space for both families to plan every celebration.
          </p>
          <div className="mt-7 flex w-full max-w-[20rem] flex-col gap-md sm:w-auto sm:max-w-none sm:flex-row">
            <StartPlanning />
            <a href="#how-it-works" className="inline-flex min-h-12 items-center justify-center rounded-sm border border-outline-strong bg-surface-elevated px-lg text-sm font-medium transition-colors hover:border-primary">
              See How It Works
            </a>
          </div>
        </section>

        <div id="experience" className="mx-auto max-w-[1184px] scroll-mt-24 px-base sm:px-xl">
          <WorkspacePreview />
          <section id="how-it-works" className="scroll-mt-20 py-16 text-center lg:py-24">
            <h2 className="font-editorial text-4xl font-semibold sm:text-5xl">How it works</h2>
            <ol className="mt-xl grid gap-xl md:grid-cols-3">
              {steps.map(([title, description], index) => (
                <li key={title}>
                  <span aria-hidden="true" className="font-editorial text-3xl italic text-primary">0{index + 1}</span>
                  <h3 className="mt-sm font-semibold">{title}</h3>
                  <p className="mt-xs text-sm leading-6 text-on-surface-secondary">{description}</p>
                </li>
              ))}
            </ol>
          </section>

          <div className="grid gap-xl md:grid-cols-2">
            <section id="wedding-websites" className="scroll-mt-24">
              <Image src="/images/mehendi-courtyard.jpg" alt="Ivory cushions in a courtyard prepared for Mehendi" width={800} height={500} loading="lazy" sizes="(min-width: 768px) 50vw, 100vw" className="aspect-[8/5] w-full rounded-md object-cover" />
              <h2 className="mt-base font-editorial text-3xl font-semibold">Wedding website themes</h2>
              <p className="mt-xs text-sm text-on-surface-secondary">Choose a theme and share your schedule with guests.</p>
            </section>
            <section id="memories" className="scroll-mt-24">
              <Image src="/images/sangeet-lanterns.jpg" alt="Lanterns lighting a Udaipur courtyard at dusk" width={800} height={500} loading="lazy" sizes="(min-width: 768px) 50vw, 100vw" className="aspect-[8/5] w-full rounded-md object-cover" />
              <h2 className="mt-base font-editorial text-3xl font-semibold">Private photo gallery</h2>
              <p className="mt-xs text-sm text-on-surface-secondary">Guests scan a QR code to share their photos.</p>
            </section>
          </div>
          <div className="py-16 text-center">
            <StartPlanning />
          </div>
        </div>
      </main>

      <footer className="border-t border-outline bg-surface py-xl">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-base px-base sm:flex-row sm:items-center md:px-xl">
          <div>
            <p className="font-editorial text-2xl font-medium leading-8 text-on-surface">
              MyDreamWedding
            </p>
            <p className="text-[13px] leading-5 text-on-surface-secondary">
              Every detail. Every moment. Together.
            </p>
          </div>
          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center gap-lg text-[13px] leading-5 text-on-surface-secondary"
          >
            <a href="#experience" className="hover:text-on-surface">
              Features
            </a>
            <a href="#wedding-websites" className="hover:text-on-surface">
              Themes
            </a>
            <a href="#memories" className="hover:text-on-surface">
              Gallery
            </a>
            <Link href="/login" className="hover:text-on-surface">
              Sign In
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
