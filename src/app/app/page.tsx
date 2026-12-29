import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, CardDescription, CardHeader, CardTitle, EmptyState } from "@/components/ui";
import { formatINR, formatWeddingDate, formatWeddingDateTime } from "@/lib/format";
import { isTaskOverdue } from "@/modules/tasks/overdue";
import type { TaskStatus } from "@/modules/tasks/models";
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
          <section className="rounded-md border border-outline bg-surface-elevated p-lg">
            <div className="mb-base flex items-center justify-between gap-base">
              <h2 className="text-xl font-semibold leading-7 text-on-surface">
                Upcoming Events
              </h2>
              <Link href="/app/events" className="text-xs font-medium text-primary hover:underline">
                {overview.summary.events === 1
                  ? "View 1 event"
                  : overview.summary.events > 1
                    ? `View all ${overview.summary.events} events`
                    : "Manage events"}
              </Link>
            </div>
            {overview.upcomingEvents.length === 0 ? (
              <EmptyState
                title="No upcoming ceremonies yet"
                description="Add your Roka, Mehendi, Haldi, Sangeet, Wedding, or Reception to build the schedule."
                action={
                  <Link
                    href="/app/events"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
                  >
                    Add Wedding Event
                  </Link>
                }
              />
            ) : (
              <div className="divide-y divide-outline">
                {overview.upcomingEvents.map((event) => (
                  <div
                    key={event.id}
                    className="flex flex-col justify-between gap-xs py-md sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-semibold leading-5 text-on-surface">
                        {event.name}
                      </p>
                      <p className="text-[13px] leading-5 tabular-nums text-on-surface-secondary">
                        {formatWeddingDateTime(event.startsAt, wedding.timeZone)}
                        {event.venueName ? ` · ${event.venueName}` : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-md border border-outline bg-surface-elevated p-lg">
            <div className="mb-base flex items-center justify-between gap-base">
              <h2 className="text-xl font-semibold leading-7 text-on-surface">Upcoming Tasks</h2>
              <Link href="/app/tasks" className="text-xs font-medium text-primary hover:underline">
                {overview.summary.tasks.total > 0
                  ? `${overview.summary.tasks.completed} / ${overview.summary.tasks.total} completed`
                  : "Manage tasks"}
              </Link>
            </div>
            {overview.upcomingTasks.length === 0 ? (
              <EmptyState
                title={
                  overview.summary.tasks.total > 0
                    ? "All tasks completed"
                    : "No tasks scheduled yet"
                }
                description={
                  overview.summary.tasks.total > 0
                    ? "Every wedding task on your list is marked complete."
                    : "Add tasks and assign family members to stay organised ahead of every ceremony."
                }
                action={
                  <Link
                    href="/app/tasks"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
                  >
                    {overview.summary.tasks.total > 0 ? "View Tasks" : "Add First Task"}
                  </Link>
                }
              />
            ) : (
              <div className="divide-y divide-outline">
                {overview.upcomingTasks.map((task) => {
                  const overdue = isTaskOverdue(
                    task.dueDate,
                    task.status as TaskStatus,
                    wedding.timeZone,
                  );
                  const priorityVariant =
                    task.priority === "HIGH"
                      ? "error"
                      : task.priority === "MEDIUM"
                        ? "warning"
                        : "neutral";
                  return (
                    <div
                      key={task.id}
                      className="flex flex-wrap items-center justify-between gap-sm py-md"
                    >
                      <div>
                        <p className="text-sm font-medium leading-5 text-on-surface">
                          {task.title}
                        </p>
                        <p
                          className={`text-[13px] leading-5 tabular-nums ${
                            overdue ? "font-medium text-error" : "text-on-surface-secondary"
                          }`}
                        >
                          {task.dueDate
                            ? `${formatWeddingDate(task.dueDate, wedding.timeZone)}${
                                overdue ? " · Overdue" : ""
                              }`
                            : "No due date"}
                        </p>
                      </div>
                      <Badge variant={priorityVariant}>
                        {task.priority === "HIGH"
                          ? "High"
                          : task.priority === "MEDIUM"
                            ? "Medium"
                            : "Low"}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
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
                <dt className="text-on-surface-secondary">Events</dt>
                <dd className="font-medium tabular-nums text-on-surface">
                  {overview.summary.events}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-base py-sm">
                <dt className="text-on-surface-secondary">Tasks</dt>
                <dd className="font-medium tabular-nums text-on-surface">
                  {overview.summary.tasks.completed} / {overview.summary.tasks.total}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-base py-sm">
                <dt className="text-on-surface-secondary">Guests</dt>
                <dd className="font-medium tabular-nums text-on-surface">
                  {overview.summary.guests}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-base py-sm">
                <dt className="text-on-surface-secondary">RSVPs Attending</dt>
                <dd className="font-medium tabular-nums text-on-surface">
                  {overview.summary.rsvps.attending} ({overview.summary.rsvps.totalPeopleAttending}{" "}
                  {overview.summary.rsvps.totalPeopleAttending === 1 ? "person" : "people"})
                </dd>
              </div>
              <div className="flex items-center justify-between gap-base py-sm">
                <dt className="text-on-surface-secondary">RSVPs Pending</dt>
                <dd className="font-medium tabular-nums text-on-surface">
                  {overview.summary.rsvps.pending}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-base py-sm">
                <dt className="text-on-surface-secondary">Not Attending</dt>
                <dd className="font-medium tabular-nums text-on-surface">
                  {overview.summary.rsvps.notAttending}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-base py-sm">
                <dt className="text-on-surface-secondary">Vendors</dt>
                <dd className="font-medium tabular-nums text-on-surface">
                  {overview.summary.vendors}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-base py-sm">
                <dt className="text-on-surface-secondary">Total Expenses</dt>
                <dd className="font-medium tabular-nums text-on-surface">
                  {formatINR(overview.summary.totalExpensePaise)}
                </dd>
              </div>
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
