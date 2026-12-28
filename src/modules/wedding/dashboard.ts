import "server-only";
import { getTotalExpensePaiseForDashboard } from "@/modules/expenses/service";
import { getUpcomingEventsForDashboard } from "@/modules/events/service";
import { getRsvpSummary } from "@/modules/guests/service";
import { getTaskStatsForDashboard } from "@/modules/tasks/service";
import { getVendorCountForDashboard } from "@/modules/vendors/service";
import { getWeddingById } from "./service";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface DashboardSummary {
  events: number;
  tasks: {
    total: number;
    completed: number;
  };
  guests: number;
  rsvps: {
    pending: number;
    attending: number;
    notAttending: number;
    totalPeopleAttending: number;
  };
  totalExpensePaise: number;
  vendors: number;
}

export interface DashboardOverview {
  wedding: {
    id: string;
    brideName: string;
    groomName: string;
    title: string | null;
    weddingDate: string;
    timeZone: string;
    city: string | null;
    state: string | null;
  };
  countdown: {
    weddingDate: string;
    daysRemaining: number;
  };
  summary: DashboardSummary;
  upcomingEvents: Array<{
    id: string;
    name: string;
    type: string | null;
    startsAt: string;
    endsAt: string | null;
    venueName: string | null;
  }>;
  upcomingTasks: Array<{
    id: string;
    title: string;
    dueDate: string | null;
    priority: string;
    status: string;
  }>;
}

function dateOnlyToUtcMs(dateOnly: string): number {
  const [year = 1970, month = 1, day = 1] = dateOnly.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function formatDateInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(date);

  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function computeDaysRemaining(
  weddingDate: string,
  timeZone: string,
  now = new Date(),
): number {
  const todayInWeddingTz = formatDateInTimeZone(now, timeZone);
  return Math.round((dateOnlyToUtcMs(weddingDate) - dateOnlyToUtcMs(todayInWeddingTz)) / MS_PER_DAY);
}

export async function getDashboardOverview(
  weddingId: string,
  now = new Date(),
): Promise<DashboardOverview> {
  const [wedding, eventStats, taskStats, rsvpSummary, vendorCount, totalExpensePaise] =
    await Promise.all([
      getWeddingById(weddingId),
      getUpcomingEventsForDashboard(weddingId, now),
      getTaskStatsForDashboard(weddingId),
      getRsvpSummary(weddingId),
      getVendorCountForDashboard(weddingId),
      getTotalExpensePaiseForDashboard(weddingId),
    ]);
  const daysRemaining = computeDaysRemaining(wedding.weddingDate, wedding.timeZone, now);

  return {
    wedding: {
      id: wedding.id,
      brideName: wedding.brideName,
      groomName: wedding.groomName,
      title: wedding.title,
      weddingDate: wedding.weddingDate,
      timeZone: wedding.timeZone,
      city: wedding.location.city,
      state: wedding.location.state,
    },
    countdown: {
      weddingDate: wedding.weddingDate,
      daysRemaining,
    },
    summary: {
      events: eventStats.totalActive,
      tasks: {
        total: taskStats.total,
        completed: taskStats.completed,
      },
      guests: rsvpSummary.totalGuests,
      rsvps: {
        pending: rsvpSummary.pendingInvitations,
        attending: rsvpSummary.attendingInvitations,
        notAttending: rsvpSummary.notAttendingInvitations,
        totalPeopleAttending: rsvpSummary.totalPeopleAttending,
      },
      totalExpensePaise,
      vendors: vendorCount,
    },
    upcomingEvents: eventStats.upcoming,
    upcomingTasks: taskStats.upcoming,
  };
}
