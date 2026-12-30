import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

const redirectMock = vi.fn((url: string): never => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const getServerWorkspaceContextMock = vi.fn();
const getDashboardOverviewMock = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));
vi.mock("@/modules/wedding/server", () => ({
  getServerWorkspaceContext: () => getServerWorkspaceContextMock(),
}));
vi.mock("@/modules/wedding/dashboard", () => ({
  getDashboardOverview: (weddingId: string) => getDashboardOverviewMock(weddingId),
}));

import DashboardPage from "../../src/app/app/page";

afterEach(() => {
  cleanup();
  redirectMock.mockClear();
  getServerWorkspaceContextMock.mockReset();
  getDashboardOverviewMock.mockReset();
});

describe("DashboardPage", () => {
  test("redirects unauthenticated users to /login and users without a wedding to onboarding", async () => {
    getServerWorkspaceContextMock.mockResolvedValueOnce({ status: "unauthenticated" });
    await expect(DashboardPage()).rejects.toThrow("NEXT_REDIRECT:/login");

    getServerWorkspaceContextMock.mockResolvedValueOnce({ status: "no_wedding" });
    await expect(DashboardPage()).rejects.toThrow("NEXT_REDIRECT:/onboarding/create-wedding");
  });

  test("prioritises overdue work without losing the pending RSVP shortcut", async () => {
    getServerWorkspaceContextMock.mockResolvedValueOnce({
      status: "authenticated", context: { weddingId: "w1" },
    });
    getDashboardOverviewMock.mockResolvedValueOnce({
      wedding: { title: "Our wedding", weddingDate: "2027-02-14", timeZone: "Asia/Kolkata" },
      countdown: { daysRemaining: 12 },
      summary: {
        events: 1, guests: 2, vendors: 1, totalExpensePaise: 0,
        tasks: { completed: 0, total: 1 },
        rsvps: { pending: 2, attending: 0, notAttending: 0, totalPeopleAttending: 0 },
      },
      upcomingEvents: [],
      upcomingTasks: [{ id: "t", title: "Confirm venue", priority: "HIGH",
        dueDate: "2001-02-01T12:00:00Z", status: "TODO" }],
    });
    render(await DashboardPage());
    const link = screen.getByRole("link", { name: "Review overdue tasks" });
    expect(document.querySelector(link.getAttribute("href")!)?.textContent).toContain("Confirm venue");
    expect(screen.getByRole("link", { name: "2 pending" }).getAttribute("href")).toBe("/app/guests?pending=1");
  });

  test("renders wedding identity, countdown, and honest empty state", async () => {
    getServerWorkspaceContextMock.mockResolvedValueOnce({
      status: "authenticated",
      context: {
        sessionId: "s1",
        user: { id: "u1", name: "Meera Kapoor", email: "meera@example.com" },
        membershipId: "m1",
        weddingId: "w1",
        role: "ADMIN",
      },
    });
    getDashboardOverviewMock.mockResolvedValueOnce({
      wedding: {
        id: "w1",
        brideName: "Meera",
        groomName: "Aarav",
        title: "Aarav & Meera",
        weddingDate: "2027-02-14",
        timeZone: "Asia/Kolkata",
        city: "Udaipur",
        state: "Rajasthan",
      },
      countdown: {
        weddingDate: "2027-02-14",
        daysRemaining: 42,
      },
      summary: {
        events: 0,
        tasks: { total: 0, completed: 0 },
        guests: 0,
        rsvps: { pending: 0, attending: 0, notAttending: 0, totalPeopleAttending: 0 },
        totalExpensePaise: 0,
        vendors: 0,
      },
      upcomingEvents: [],
      upcomingTasks: [],
    });

    const ui = await DashboardPage();
    render(ui);

    expect(screen.getByRole("heading", { level: 1, name: "Aarav & Meera" })).toBeTruthy();
    expect(screen.getByText("42 days")).toBeTruthy();
    expect(screen.getByText("14 February 2027 · Udaipur, Rajasthan")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "No upcoming ceremonies yet" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add Wedding Event" }).getAttribute("href")).toBe(
      "/app/events",
    );
    expect(screen.getByRole("heading", { name: "No tasks scheduled yet" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add First Task" }).getAttribute("href")).toBe(
      "/app/tasks",
    );
    expect(screen.getByText("0 / 0")).toBeTruthy();
  });
});
