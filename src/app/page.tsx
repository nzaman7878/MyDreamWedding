import Image from "next/image";
import Link from "next/link";
import { LandingHeader } from "@/components/marketing/landing-header";
import { SampleChecklist } from "@/components/marketing/sample-checklist";
import { Pavilion } from "@/components/ui/pavilion";
import { formatINR } from "@/lib/format";

const metrics = [
  ["Events", "6"],
  ["People attending", "142"],
  ["Guests invited", "186"],
  ["Expenses", formatINR(124500000)],
];

const events = [
  ["12", "Mehendi", "11:00 am"],
  ["13", "Sangeet", "7:00 pm"],
  ["14", "Wedding ceremony", "10:00 am"],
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
      <div className="p-base sm:p-xl">
        <div className="flex flex-wrap items-center justify-between gap-md">
          <div>
            <h2 className="font-editorial text-3xl font-semibold tracking-tight sm:text-4xl">Aarav &amp; Meera</h2>
            <p className="mt-xs text-sm tabular-nums text-on-surface-secondary">14 February 2027 · Udaipur</p>
          </div>
          <p className="font-editorial text-2xl italic text-primary">42 days to go</p>
        </div>
        <dl className="my-lg grid grid-cols-2 gap-sm tabular-nums sm:gap-base lg:grid-cols-4">
          {metrics.map(([label, value]) => (
            <div key={label} className="border-t border-outline pt-md">
              <dt className="text-xs font-medium text-on-surface-secondary">{label}</dt>
              <dd className="mt-sm text-base font-semibold tracking-tight sm:text-2xl">{value}</dd>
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
          <SampleChecklist />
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
        <section className="mx-auto grid max-w-7xl items-center gap-xl px-lg py-xl md:grid-cols-[.95fr_1.05fr] md:px-xl md:py-14 xl:gap-16">
          <div className="lg:pl-xl">
            <h1 className="font-editorial text-[clamp(3.1rem,6.4vw,5.7rem)] font-medium leading-[.99] tracking-[-0.04em] text-primary">
              Two families.{" "}
              <em className="block">One celebration.</em>
            </h1>
            <p className="mt-lg max-w-[26rem] text-base leading-7 text-pretty text-on-surface-secondary lg:text-lg">
              Plan your wedding together. Share the guest list, divide up tasks and keep track of every rupee, from the Mehendi to the reception.
            </p>
            <div className="mt-lg flex flex-wrap items-center gap-base lg:gap-lg">
              <StartPlanning />
              <a href="#how-it-works" className="inline-flex min-h-12 items-center text-sm font-semibold text-primary underline decoration-accent underline-offset-8">
                See How It Works
              </a>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[37rem] rounded-t-[50%_42%] border border-accent p-sm md:p-md">
            <Image src="/images/hero-udaipur-wedding.jpg" alt="A wedding ceremony under a flower-lined mandap"
              width={960} height={940} preload sizes="(min-width: 768px) 45vw, 95vw"
              className="aspect-[1.05] w-full rounded-t-[50%_42%] object-cover" />
          </div>
        </section>
        <div id="experience" className="mx-auto max-w-7xl scroll-mt-24 px-lg md:px-xl">
          <section id="how-it-works" className="grid scroll-mt-20 items-center gap-xl border-t border-outline-strong py-14 lg:grid-cols-[1fr_2fr] lg:gap-14">
            <div>
              <Pavilion className="mb-lg w-32 text-accent" />
              <h2 className="font-editorial text-4xl font-semibold leading-tight text-primary lg:text-5xl">One plan for both families</h2>
              <p className="mt-base leading-7 text-on-surface-secondary">
                Add your ceremonies, then invite family members to help. When a guest replies, everyone planning the wedding sees the new headcount.
              </p>
              <p className="mt-lg text-sm italic text-on-surface-secondary">Explore Aarav and Meera’s sample plan.</p>
            </div>
            <WorkspacePreview />
          </section>
          <div className="grid gap-xl border-t border-outline-strong pt-14 md:grid-cols-[1.15fr_1fr] md:gap-14">
            <section id="wedding-websites" className="scroll-mt-24">
              <Image src="/images/mehendi-courtyard.jpg" alt="Ivory cushions in a courtyard prepared for Mehendi" width={800} height={500} loading="lazy" sizes="(min-width: 768px) 50vw, 100vw" className="aspect-[8/5] w-full rounded-md object-cover" />
              <h2 className="mt-base font-editorial text-3xl font-semibold">Wedding website themes</h2>
              <p className="mt-xs text-sm text-on-surface-secondary">Choose a theme and share your schedule with guests.</p>
            </section>
            <section id="memories" className="scroll-mt-24 md:mt-14">
              <Image src="/images/sangeet-lanterns.jpg" alt="Lanterns lighting a Udaipur courtyard at dusk" width={800} height={500} loading="lazy" sizes="(min-width: 768px) 50vw, 100vw" className="aspect-[8/5] w-full rounded-md object-cover" />
              <h2 className="mt-base font-editorial text-3xl font-semibold">Private photo gallery</h2>
              <p className="mt-xs text-sm text-on-surface-secondary">Guests scan a QR code to share their photos.</p>
            </section>
          </div>
          <div className="mt-14 flex flex-wrap items-center justify-between gap-lg border-t border-outline-strong py-12">
            <h2 className="font-editorial text-4xl font-semibold text-primary">Start with your wedding date.</h2>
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
            className="flex flex-wrap items-center gap-x-base gap-y-xs text-sm leading-5 text-on-surface-secondary [&_a]:inline-flex [&_a]:min-h-11 [&_a]:min-w-11 [&_a]:items-center"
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
