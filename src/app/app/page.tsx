import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardDescription, CardHeader, CardTitle, EmptyState } from "@/components/ui";
import { formatWeddingDate } from "@/lib/format";
import { getDashboardOverview } from "@/modules/wedding/dashboard";
import { getServerWorkspaceContext } from "@/modules/wedding/server";

export const metadata: Metadata = {
  title: "Dashboard — MyDreamWedding",
};

export const dynamic = "force-dynamic";

function formatCountdown(daysRemaining: number): { value: string; caption: string } {
  if (daysRemaining > 1) {
    return { value: `${daysRemaining} days`, caption: "until the wedding ceremony" };
  }
  if (daysRemaining === 1) {
    return { value: "1 day", caption: "until the wedding ceremony" };
  }
  if (daysRemaining === 0) {
    return { value: "Today", caption: "is the wedding ceremony" };
  }
  return {
    value: `${Math.abs(daysRemaining)} ${Math.abs(daysRemaining) === 1 ? "day" : "days"} ago`,
    caption: "since the wedding ceremony",
  };
}

export default async function DashboardPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const overview = await getDashboardOverview(workspace.context.weddingId);
  const { wedding, countdown } = overview;
  const displayTitle = wedding.title ?? `${wedding.groomName} & ${wedding.brideName}`;
  const locationParts = [wedding.city, wedding.state].filter(Boolean).join(", ");
  const dateLabel = formatWeddingDate(wedding.weddingDate, wedding.timeZone);
  const countdownText = formatCountdown(countdown.daysRemaining);

  return (
    <div className="flex flex-col gap-xl">
      {/* Editorial Wedding Identity Banner */}
      <section className="flex flex-col justify-between gap-lg rounded-md border border-outline bg-surface-elevated p-lg sm:flex-row sm:items-center">
        <div className="flex flex-col gap-xs">
          <p className="text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
            Wedding Workspace
          </p>
          <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
            {displayTitle}
          </h1>
          <p className="text-sm leading-[22px] tabular-nums text-on-surface-secondary">
            {locationParts ? `${dateLabel} · ${locationParts}` : dateLabel}
          </p>
        </div>
        <div className="border-t border-outline pt-base sm:border-t-0 sm:pt-0 sm:text-right">
          <p className="font-editorial text-[28px] font-medium leading-8 tabular-nums text-primary">
            {countdownText.value}
          </p>
          <p className="mt-0.5 text-[13px] leading-5 text-on-surface-secondary">
            {countdownText.caption}
          </p>
        </div>
      </section>

      {/* Available workspace summary & honest empty states */}
      <div className="grid grid-cols-1 gap-lg lg:grid-cols-12">
        <div className="flex flex-col gap-lg lg:col-span-8">
          <EmptyState
            title="Your wedding workspace is ready"
            description="Events, tasks, guests, expenses, and gallery views will appear here automatically as each planning module is enabled."
            action={
              <Link
                href="/app/settings/wedding"
                className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
              >
                Review Wedding Details
              </Link>
            }
          />
        </div>

        <div className="flex flex-col gap-lg lg:col-span-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Workspace Profile</CardTitle>
                <CardDescription>
                  Signed in as {workspace.context.role === "ADMIN" ? "Admin" : "Manager"}
                </CardDescription>
              </div>
            </CardHeader>
            <dl className="mt-base divide-y divide-outline text-sm">
              <div className="flex items-center justify-between gap-base py-sm">
                <dt className="text-on-surface-secondary">Couple</dt>
                <dd className="font-medium text-on-surface">
                  {wedding.brideName} &amp; {wedding.groomName}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-base py-sm">
                <dt className="text-on-surface-secondary">Date</dt>
                <dd className="tabular-nums text-on-surface">{dateLabel}</dd>
              </div>
              <div className="flex items-center justify-between gap-base py-sm">
                <dt className="text-on-surface-secondary">Timezone</dt>
                <dd className="text-on-surface">{wedding.timeZone}</dd>
              </div>
            </dl>
            <div className="mt-base border-t border-outline pt-base">
              <Link
                href="/app/settings/wedding"
                className="text-sm font-medium text-primary hover:underline"
              >
                Edit Wedding Details
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
