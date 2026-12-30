import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { WorkspaceShell } from "../../src/components/workspace/workspace-shell";

const pushMock = vi.fn();
const refreshMock = vi.fn();
let mockPathname = "/app";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

beforeEach(() => {
  pushMock.mockReset();
  refreshMock.mockReset();
  mockPathname = "/app";
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("WorkspaceShell", () => {
  test("displays wedding identity, active route, and only implemented navigation links", () => {
    render(
      <WorkspaceShell
        weddingTitle="Aarav & Meera"
        weddingDateLabel="14 February 2027"
        cityLabel="Udaipur"
        userName="Meera Kapoor"
        userInitials="MK"
        role="ADMIN"
      >
        <h1>Overview content</h1>
      </WorkspaceShell>,
    );

    expect(screen.getAllByText("Aarav & Meera").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("14 February 2027 · Udaipur")).toBeTruthy();

    const nav = screen.getByRole("navigation", { name: "Workspace navigation" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/app",
      "/app/events",
      "/app/tasks",
      "/app/guests",
      "/app/vendors",
      "/app/expenses",
      "/app/website",
      "/app/livestream",
      "/app/photos",
      "/app/settings/wedding",
      "/app/settings/members",
    ]);
    expect(within(nav).getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });

  test("displays wedding members navigation link for managers as well", () => {
    render(
      <WorkspaceShell
        weddingTitle="Aarav & Meera"
        weddingDateLabel="14 February 2027"
        cityLabel="Udaipur"
        userName="Rohan Kapoor"
        userInitials="RK"
        role="MANAGER"
      >
        <h1>Overview content</h1>
      </WorkspaceShell>,
    );

    const nav = screen.getByRole("navigation", { name: "Workspace navigation" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/app",
      "/app/events",
      "/app/tasks",
      "/app/guests",
      "/app/vendors",
      "/app/expenses",
      "/app/website",
      "/app/livestream",
      "/app/photos",
      "/app/settings/wedding",
      "/app/settings/members",
    ]);
  });

  test("manages mobile drawer focus entry, Escape close, and focus restoration", () => {
    render(
      <WorkspaceShell
        weddingTitle="Aarav & Meera"
        weddingDateLabel="14 February 2027"
        cityLabel="Udaipur"
        userName="Meera Kapoor"
        userInitials="MK"
        role="MANAGER"
      >
        <p>Main view</p>
      </WorkspaceShell>,
    );

    const openBtn = screen.getByRole("button", { name: "Open navigation menu" });
    openBtn.focus();
    fireEvent.click(openBtn);

    const dialog = screen.getByRole("dialog", { name: "Workspace navigation" });
    const closeBtn = within(dialog).getByRole("button", { name: "Close navigation menu" });
    expect(document.activeElement).toBe(closeBtn);
    expect(openBtn.getAttribute("aria-expanded")).toBe("true");

    fireEvent.keyDown(closeBtn, { key: "Tab", shiftKey: true });
    const signOut = within(dialog).getByRole("button", { name: "Sign Out" });
    expect(document.activeElement).toBe(signOut);
    fireEvent.keyDown(signOut, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Workspace navigation" })).toBeNull();
    expect(openBtn.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(openBtn);
  });

  test("signs out via POST /api/auth/logout and redirects to /login", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), { status: 200 }),
    );

    render(
      <WorkspaceShell
        weddingTitle="Aarav & Meera"
        weddingDateLabel="14 February 2027"
        cityLabel="Udaipur"
        userName="Meera Kapoor"
        userInitials="MK"
        role="ADMIN"
      >
        <p>Main view</p>
      </WorkspaceShell>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign Out" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", { method: "POST" });
      expect(pushMock).toHaveBeenCalledWith("/login");
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });
});
