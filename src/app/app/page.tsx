import type { Metadata } from "next";
import { Pavilion } from "@/components/ui/pavilion";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, EmptyState } from "@/components/ui";
import { formatINR, formatWeddingDate, formatWeddingTime } from "@/lib/format";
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
    value: `${Math.abs(daysRemaining)} ${Math.abs(daysRemaining) === 1 ? "day" : "days"}`,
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

  const { summary } = overview;
  const { tasks, rsvps } = summary;
  const checklist = overview.upcomingTasks.map(task => ({
    ...task,
    overdue: isTaskOverdue(task.dueDate, task.status as TaskStatus, wedding.timeZone),
  }));
  const hasOverdue = checklist.some(task => task.overdue);
  const nextStep = hasOverdue ? ["Review overdue tasks", "#family-checklist"]
    : !summary.events ? ["Plan your first ceremony", "/app/events"]
    : !summary.guests ? ["Start your guest list", "/app/guests"]
    : rsvps.pending ? [`Review ${rsvps.pending} pending RSVP${rsvps.pending === 1 ? "" : "s"}`, "/app/guests?pending=1"]
    : tasks.total > tasks.completed ? ["Review open tasks", "/app/tasks"]
    : ["Review your schedule", "/app/events"];
  const stats = [
    ["Households", summary.guests, "/app/guests"],
    ["People attending", rsvps.totalPeopleAttending, "/app/guests"],
    ["Tasks done", `${tasks.completed} / ${tasks.total}`, "/app/tasks"],
    ["Total expenses", formatINR(summary.totalExpensePaise), "/app/expenses"],
  ] as const;

  return (
    <div className="flex w-full flex-col gap-base sm:gap-lg [overflow-wrap:anywhere]">
      <section className="relative isolate flex flex-wrap items-center justify-between gap-sm sm:gap-base overflow-hidden rounded-md bg-primary p-base text-white sm:px-xl sm:py-10">
        <Pavilion className="absolute bottom-0 right-0 -z-10 w-[31%] text-accent opacity-60 sm:hidden xl:left-1/2 xl:block xl:-translate-x-1/2" />
        <div className="xl:max-w-[35%]">
          <h1 className="font-editorial text-4xl font-medium leading-tight sm:text-5xl">{displayTitle}</h1>
          <p className="mt-xs text-sm tabular-nums text-surface-muted">
            {locationParts ? `${dateLabel} · ${locationParts}` : dateLabel}
          </p>
        </div>
        <div className="max-sm:flex max-sm:w-full max-sm:flex-wrap max-sm:items-baseline max-sm:gap-x-sm max-sm:pr-[24%] sm:text-right">
          <p className="font-editorial text-3xl font-medium italic lining-nums sm:text-5xl">{countdownText.value}</p>
          <p className="text-sm text-surface-muted"><span className="max-sm:sr-only">{countdownText.caption}</span>
            {countdown.daysRemaining !== 0 && (
              <span className="sm:hidden" aria-hidden="true">{countdown.daysRemaining > 0 ? "to go" : "since the wedding"}</span>
            )}</p>
        </div>
      </section>

      <nav aria-label="Planning progress" className="grid grid-cols-2 gap-y-md border-b border-outline-strong pb-base md:grid-cols-4">
        {stats.map(([label, value, href]) => (
          <Link key={label} href={href} className="group pl-md even:border-l md:border-l border-outline-strong md:first:border-0">
            <span className="block text-sm text-on-surface-secondary group-hover:underline">{label}</span>
            <strong className="mt-xs block text-xl font-semibold tabular-nums text-primary lg:text-2xl">{value}</strong>
            {label === "Tasks done" && tasks.total > 0 &&
              <progress aria-label="Tasks complete" className="mt-sm block h-1 w-2/3 accent-primary" value={tasks.completed} max={tasks.total} />}
          </Link>
        ))}
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-md">
        <Link className="inline-flex min-h-11 items-center justify-between max-sm:w-full gap-lg rounded-sm bg-primary px-base text-sm font-semibold text-white hover:bg-primary-hover" href={nextStep[1]}>
          {nextStep[0]} <span aria-hidden="true">→</span>
        </Link>
        <p className="text-sm text-on-surface-secondary tabular-nums">
          RSVPs · {rsvps.attending} attending · {hasOverdue && rsvps.pending > 0 ? (
            <Link className="inline-flex min-h-11 items-center text-primary underline underline-offset-4" href="/app/guests?pending=1">
              {rsvps.pending} pending
            </Link>
          ) : `${rsvps.pending} pending`} · {rsvps.notAttending} declined
        </p>
      </div>
      <div className="grid gap-xl lg:grid-cols-2">
          <section className="min-w-0">
            <div className="flex items-center justify-between gap-base border-b border-outline-strong pb-sm">
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold leading-8 text-on-surface">
                Celebrations
              </h2>
              <Link href="/app/events" className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-primary hover:underline">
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
                    className="flex items-center gap-base py-base"
                  >
                    <time aria-label={formatWeddingDate(event.startsAt, wedding.timeZone)} dateTime={event.startsAt} className="flex w-14 shrink-0 flex-col items-center border-r border-outline-strong pr-md text-primary">
                      <span className="font-editorial text-3xl font-semibold leading-8 lining-nums">{formatWeddingDate(event.startsAt, wedding.timeZone).split(" ")[0]}</span>
                      <span className="text-sm">{formatWeddingDate(event.startsAt, wedding.timeZone).split(" ")[1]?.slice(0, 3)}</span>
                    </time>
                    <div>
                      <p className="text-base font-semibold leading-5 text-on-surface">
                        {event.name}
                      </p>
                      <p className="text-sm leading-5 tabular-nums text-on-surface-secondary">
                        {formatWeddingTime(event.startsAt, wedding.timeZone)}
                        {event.venueName ? ` · ${event.venueName}` : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section id="family-checklist" tabIndex={-1} className="min-w-0 scroll-mt-20">
            <div className="flex items-center justify-between gap-base border-b border-outline-strong pb-sm">
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold leading-8 text-on-surface">Family checklist</h2>
              <Link href="/app/tasks" className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-primary hover:underline">
                View tasks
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
                {checklist.map((task) => {
                  const { overdue } = task;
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
                          className={`text-sm leading-5 tabular-nums ${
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
      <div className="flex flex-wrap items-center justify-between gap-sm border-t border-outline text-sm text-on-surface-secondary">
        <Link className="inline-flex min-h-11 items-center text-sm font-medium hover:underline" href="/app/vendors">
          {summary.vendors} {summary.vendors === 1 ? "vendor" : "vendors"} · Manage vendors
        </Link>
        <Link href="/app/settings/wedding" className="inline-flex min-h-11 items-center hover:underline">Edit Wedding Details</Link>
      </div>
    </div>
  );
}
