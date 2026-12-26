import Image from "next/image";
import Link from "next/link";
import { LandingHeader } from "@/components/marketing/landing-header";
import { Badge } from "@/components/ui";
import { formatINR } from "@/lib/format";

const PREVIEW_METRICS = [
  { label: "Events", value: "6" },
  { label: "Tasks", value: "32 / 48" },
  { label: "Guests", value: "186" },
  { label: "RSVPs", value: "132" },
  { label: "Expenses", value: formatINR(124500000) },
  { label: "Vendors", value: "8" },
] as const;

const PREVIEW_CEREMONIES = [
  {
    name: "Mehendi Afternoon",
    venue: "Zenana Mahal Courtyard · 12 Feb 2027",
    status: "94 Attending",
    variant: "success" as const,
  },
  {
    name: "Sangeet Evening",
    venue: "Jagmandir Island Palace · 13 Feb 2027",
    status: "128 Attending",
    variant: "success" as const,
  },
  {
    name: "Wedding Ceremony",
    venue: "City Palace Terrace · 14 Feb 2027",
    status: "42 Pending",
    variant: "warning" as const,
  },
] as const;

const PREVIEW_EXPENSES = [
  { title: "Mandap & Floral Decor", vendor: "Rajasthani Heritage Decorators", paise: 48500000 },
  { title: "Courtyard Catering Advance", vendor: "Mewar Royal Kitchens", paise: 32000000 },
  { title: "Photography Retainer", vendor: "Atelier Varma", paise: 19000000 },
] as const;

const COLLABORATION_POINTS = [
  "Role-based access for parents and family coordinators",
  "Unique guest links ready for WhatsApp or email sharing",
  "Accessible RSVP flow designed for elderly relatives",
] as const;

const ONBOARDING_STEPS = [
  {
    step: "Step One",
    title: "Create your wedding identity",
    description:
      "Add couple names, wedding dates, and your celebration city in under two minutes.",
  },
  {
    step: "Step Two",
    title: "Invite family & organise events",
    description:
      "Bring parents and coordinators into one workspace to manage ceremonies, tasks, and vendors.",
  },
  {
    step: "Step Three",
    title: "Welcome guests & preserve memories",
    description:
      "Share digital invitations, collect RSVPs, and gather every photograph in your private gallery.",
  },
] as const;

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
        {/* Asymmetric Editorial Hero */}
        <section className="mx-auto max-w-7xl px-base pb-3xl pt-2xl md:px-xl md:py-4xl">
          <div className="grid grid-cols-1 items-center gap-xl lg:grid-cols-12 lg:gap-3xl">
            <div className="flex flex-col gap-lg lg:col-span-6">
              <p className="text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
                Every detail. Every moment. Together.
              </p>
              <h1 className="font-editorial text-[34px] font-medium leading-[40px] tracking-[-0.01em] text-on-surface text-balance md:text-[52px] md:leading-[58px]">
                A beautiful wedding begins with a thoughtful plan.
              </h1>
              <p className="max-w-prose text-base font-normal leading-[26px] text-on-surface-secondary text-pretty">
                Bring your family, guests, events, expenses, and wedding memories together in one
                beautifully organised workspace.
              </p>
              <div className="flex flex-wrap items-center gap-base pt-sm">
                <Link
                  href="/signup"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium leading-5 text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
                >
                  Plan Your Wedding
                </Link>
                <a
                  href="#preview"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-sm border border-outline-strong bg-surface-elevated px-lg py-md text-sm font-medium leading-5 text-on-surface transition-colors duration-[120ms] ease-out hover:border-primary"
                >
                  Explore the Experience
                </a>
              </div>
              <p className="max-w-(--container-md) border-t border-outline pt-sm text-[13px] leading-5 text-on-surface-secondary">
                Designed for multi-day Indian celebrations—from Roka and Mehendi to the Phere and
                Reception.
              </p>
            </div>

            <div className="lg:col-span-6">
              <figure className="rounded-md border border-outline bg-surface-elevated p-sm">
                <div className="relative aspect-[4/5] w-full overflow-hidden rounded-sm">
                  <Image
                    src="/images/hero-udaipur-wedding.jpg"
                    alt="Sunlit sandstone mandap in a Udaipur courtyard dressed in ivory linen and white jasmine"
                    fill
                    priority
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className="object-cover"
                  />
                </div>
                <figcaption className="flex items-center justify-between px-sm pb-xs pt-md text-on-surface-secondary">
                  <span className="text-[13px] leading-5">City Palace Courtyard, Udaipur</span>
                  <span className="text-xs font-medium leading-4 tabular-nums">
                    14 February 2027
                  </span>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* Editorial Introduction */}
        <section
          id="experience"
          className="border-t border-outline bg-surface-elevated py-3xl md:py-4xl"
        >
          <div className="mx-auto max-w-7xl px-base md:px-xl">
            <div className="grid grid-cols-1 items-start gap-lg lg:grid-cols-12 lg:gap-2xl">
              <div className="lg:col-span-5">
                <h2 className="font-editorial text-[28px] font-medium leading-[34px] tracking-[-0.01em] text-on-surface text-balance md:text-[38px] md:leading-[44px]">
                  One calm workspace for two families coming together.
                </h2>
              </div>
              <div className="flex max-w-prose flex-col gap-base lg:col-span-7">
                <p className="text-base leading-[26px] text-on-surface-secondary text-pretty">
                  Planning an Indian wedding often means juggling scattered spreadsheets, endless
                  message threads, and last-minute guest updates. MyDreamWedding replaces the noise
                  with a single, quiet operating system built for couples, parents, and
                  coordinators.
                </p>
                <p className="text-sm leading-[22px] text-on-surface-secondary text-pretty">
                  Track every ceremony from Roka to Reception, manage household guest lists with
                  event-level RSVPs, record vendor agreements in Indian Rupees, and preserve every
                  photograph in a private family gallery.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Product Dashboard Preview */}
        <section id="preview" className="border-t border-outline py-3xl md:py-4xl">
          <div className="mx-auto max-w-7xl px-base md:px-xl">
            <div className="mb-xl flex flex-col justify-between gap-base md:flex-row md:items-end">
              <div>
                <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
                  The Workspace
                </p>
                <h2 className="text-[24px] font-semibold leading-8 tracking-[-0.01em] text-on-surface md:text-[28px] md:leading-9">
                  Clarity across every ceremony and detail
                </h2>
              </div>
              <p className="max-w-(--container-md) text-sm leading-[22px] text-on-surface-secondary">
                A unified command centre for Aarav &amp; Meera&apos;s three-day celebration in
                Udaipur.
              </p>
            </div>

            <div className="overflow-hidden rounded-md border border-outline bg-surface-elevated">
              <div className="flex flex-wrap items-center justify-between gap-base border-b border-outline bg-surface px-lg py-base">
                <div className="flex flex-wrap items-center gap-base">
                  <span className="font-editorial text-2xl font-medium leading-8 text-on-surface">
                    Aarav &amp; Meera
                  </span>
                  <span aria-hidden="true" className="hidden text-outline-strong sm:inline">
                    |
                  </span>
                  <span className="text-[13px] leading-5 tabular-nums text-on-surface-secondary">
                    14 February 2027 · Udaipur, Rajasthan
                  </span>
                </div>
                <Badge variant="primary" className="tabular-nums">
                  42 days to go
                </Badge>
              </div>

              <dl className="grid grid-cols-2 divide-y divide-outline border-b border-outline md:grid-cols-3 md:divide-x md:divide-y-0 lg:grid-cols-6">
                {PREVIEW_METRICS.map((metric) => (
                  <div key={metric.label} className="p-base md:p-lg">
                    <dt className="text-xs font-medium leading-4 text-on-surface-secondary">
                      {metric.label}
                    </dt>
                    <dd className="mt-xs text-xl font-semibold leading-7 tabular-nums text-on-surface">
                      {metric.value}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="grid grid-cols-1 divide-y divide-outline lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                <div className="p-lg lg:col-span-7">
                  <h3 className="mb-base text-base font-semibold leading-6 text-on-surface">
                    Upcoming Ceremonies
                  </h3>
                  <div className="divide-y divide-outline">
                    {PREVIEW_CEREMONIES.map((ceremony) => (
                      <div
                        key={ceremony.name}
                        className="flex flex-wrap items-center justify-between gap-base py-md"
                      >
                        <div>
                          <p className="text-sm font-medium leading-[22px] text-on-surface">
                            {ceremony.name}
                          </p>
                          <p className="text-[13px] leading-5 text-on-surface-secondary">
                            {ceremony.venue}
                          </p>
                        </div>
                        <Badge variant={ceremony.variant} className="tabular-nums">
                          {ceremony.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-surface p-lg lg:col-span-5">
                  <h3 className="mb-base text-base font-semibold leading-6 text-on-surface">
                    Recent Expenses
                  </h3>
                  <div className="divide-y divide-outline">
                    {PREVIEW_EXPENSES.map((expense) => (
                      <div
                        key={expense.title}
                        className="flex items-center justify-between gap-base py-md"
                      >
                        <div>
                          <p className="text-sm leading-[22px] text-on-surface">{expense.title}</p>
                          <p className="text-[13px] leading-5 text-on-surface-secondary">
                            {expense.vendor}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-medium leading-[22px] tabular-nums text-on-surface">
                          {formatINR(expense.paise)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Alternating Editorial Sections */}
        <section className="border-t border-outline bg-surface-elevated py-3xl md:py-4xl">
          <div className="mx-auto flex max-w-7xl flex-col gap-4xl px-base md:px-xl">
            <div className="grid grid-cols-1 items-center gap-xl lg:grid-cols-12 lg:gap-3xl">
              <div className="lg:col-span-6">
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-md border border-outline">
                  <Image
                    src="/images/mehendi-courtyard.jpg"
                    alt="Sunlit courtyard prepared for a Mehendi afternoon with brass vessels and ivory cushions"
                    fill
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className="object-cover"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-base lg:col-span-6">
                <p className="text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
                  Collaboration &amp; Invitations
                </p>
                <h2 className="font-editorial text-[28px] font-medium leading-[34px] tracking-[-0.01em] text-on-surface text-balance md:text-[38px] md:leading-[44px]">
                  Invite guests to the exact ceremonies meant for them.
                </h2>
                <p className="text-base leading-[26px] text-on-surface-secondary text-pretty">
                  An intimate Roka, a lively Mehendi, and a grand Reception rarely share the same
                  guest list. Send personalised digital invitations with event-level visibility and
                  effortless one-tap RSVPs—no app download or guest account required.
                </p>
                <ul className="flex flex-col gap-sm pt-sm text-sm leading-[22px] text-on-surface">
                  {COLLABORATION_POINTS.map((point) => (
                    <li key={point} className="flex items-start gap-sm">
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-primary"
                      >
                        <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div
              id="wedding-websites"
              className="grid grid-cols-1 items-center gap-xl lg:grid-cols-12 lg:gap-3xl"
            >
              <div className="order-2 flex flex-col gap-base lg:order-1 lg:col-span-6">
                <p className="text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
                  Websites &amp; Memories
                </p>
                <h2 className="font-editorial text-[28px] font-medium leading-[34px] tracking-[-0.01em] text-on-surface text-balance md:text-[38px] md:leading-[44px]">
                  A bespoke wedding website and a private family archive.
                </h2>
                <p className="text-base leading-[26px] text-on-surface-secondary text-pretty">
                  Publish your wedding details in minutes with three editorial themes—Heritage, The
                  Editorial, and Garden Ceremony. When celebrations begin, place a printed ivory QR
                  card on dining tables so guests can upload candid moments straight into your
                  private gallery.
                </p>
                <div className="flex flex-wrap gap-sm pt-sm">
                  {["Heritage", "The Editorial", "Garden Ceremony"].map((theme) => (
                    <span
                      key={theme}
                      className="rounded-sm border border-outline bg-surface px-md py-xs text-xs font-medium leading-4 text-on-surface"
                    >
                      {theme}
                    </span>
                  ))}
                </div>
              </div>
              <div id="memories" className="order-1 lg:order-2 lg:col-span-6">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-md border border-outline">
                  <Image
                    src="/images/sangeet-lanterns.jpg"
                    alt="Evening Udaipur courtyard illuminated by warm brass lanterns and ivory linen tables"
                    fill
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className="object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three-Step Onboarding Overview */}
        <section id="how-it-works" className="border-t border-outline py-3xl md:py-4xl">
          <div className="mx-auto max-w-7xl px-base md:px-xl">
            <div className="mb-xl max-w-(--container-2xl)">
              <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
                Getting Started
              </p>
              <h2 className="font-editorial text-[28px] font-medium leading-[34px] text-on-surface md:text-[38px] md:leading-[44px]">
                Thoughtfully structured from day one.
              </h2>
            </div>

            <ol className="grid grid-cols-1 border-t border-outline md:grid-cols-3">
              {ONBOARDING_STEPS.map((item, index) => (
                <li
                  key={item.step}
                  className={`flex flex-col gap-sm py-lg border-b border-outline md:border-b-0 ${
                    index === 0
                      ? "md:border-r md:pr-lg"
                      : index === 1
                        ? "md:border-r md:px-lg"
                        : "md:pl-lg"
                  }`}
                >
                  <span className="text-xs font-medium leading-4 text-on-surface-secondary">
                    {item.step}
                  </span>
                  <h3 className="text-xl font-semibold leading-7 tracking-[-0.01em] text-on-surface">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-[22px] text-on-surface-secondary">
                    {item.description}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Final Call to Action */}
        <section className="border-t border-outline bg-surface-muted py-3xl md:py-4xl">
          <div className="mx-auto flex max-w-(--container-3xl) flex-col items-center gap-lg px-base text-center md:px-xl">
            <h2 className="font-editorial text-[28px] font-medium leading-[34px] text-on-surface text-balance md:text-[38px] md:leading-[44px]">
              Begin planning with calm and clarity.
            </h2>
            <p className="max-w-(--container-xl) text-base leading-[26px] text-on-surface-secondary text-pretty">
              Set up your wedding workspace for free and invite your family to collaborate together.
            </p>
            <Link
              href="/signup"
              className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-primary px-xl py-md text-sm font-medium leading-5 text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
            >
              Plan Your Wedding
            </Link>
          </div>
        </section>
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
