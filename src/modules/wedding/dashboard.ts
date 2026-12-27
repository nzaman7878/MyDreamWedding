import "server-only";
import { getUpcomingEventsForDashboard } from "@/modules/events/service";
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
  upcomingTasks: Array<{ id: string; title: string; dueDate: string | null; priority: string }>;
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
  const [wedding, eventStats] = await Promise.all([
    getWeddingById(weddingId),
    getUpcomingEventsForDashboard(weddingId, now),
  ]);
  const daysRemaining = computeDaysRemaining(wedding.weddingDate, wedding.timeZone, now);

  // Additional module summaries (tasks, guests, expenses, vendors) plug in as Phases 16–26 land.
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
        total: 0,
        completed: 0,
      },
      guests: 0,
      rsvps: {
        pending: 0,
        attending: 0,
        notAttending: 0,
      },
      totalExpensePaise: 0,
      vendors: 0,
    },
    upcomingEvents: eventStats.upcoming,
    upcomingTasks: [],
  };
}
