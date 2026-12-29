import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { GuestGalleryView } from "../../src/components/gallery/guest-gallery-view";
import { MemberInvitationsPanel } from "../../src/components/members/member-invitations-panel";
import { MemberRosterPanel } from "../../src/components/members/member-roster-panel";
import { PhotosManager } from "../../src/components/photos/photos-manager";
import { TasksManager } from "../../src/components/tasks/tasks-manager";
import { WorkspaceShell } from "../../src/components/workspace/workspace-shell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/app",
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function walkTsxFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...walkTsxFiles(full));
    } else if (entry.endsWith(".tsx")) {
      results.push(full);
    }
  }
  return results.sort();
}

describe("Phase 39 — Responsive and accessibility checks", () => {
  test("globals.css enforces reduced motion, visible focus outlines, and full max-w container scale", () => {
    const css = readFileSync(path.join(process.cwd(), "src", "app", "globals.css"), "utf8");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(":focus-visible");
    expect(css).toContain(".max-w-md");
    expect(css).toContain("max-width: 28rem;");
    expect(css).toContain(".max-w-4xl");
    expect(css).toContain("max-width: 56rem;");
  });

  test("no component uses sub-44px min-h interactive target classes", () => {
    const files = walkTsxFiles(path.join(process.cwd(), "src", "components"));
    const sub44Pattern = /min-h-\[(?:[1-3]\d|4[0-3])px\]/;
    for (const file of files) {
      const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
      const content = readFileSync(file, "utf8");
      expect(sub44Pattern.test(content), `${rel} contains sub-44px min-h target`).toBe(false);
    }
  });

  test("WorkspaceShell provides skip link, long-name handling, and Escape focus restoration", () => {
    const longTitle =
      "Aishwaryakumar & Padmavathidevi Grand Royal Heritage Celebration Udaipur 2027";
    const longName = "Venkataramanasubramanian Krishnamoorthy";

    render(
      <WorkspaceShell
        weddingTitle={longTitle}
        weddingDateLabel="14 February 2027"
        cityLabel="Udaipur"
        userName={longName}
        userInitials="VK"
        role="ADMIN"
      >
        <div>Dashboard Content</div>
      </WorkspaceShell>,
    );

    const skipLink = screen.getByRole("link", { name: "Skip to main content" });
    expect(skipLink.getAttribute("href")).toBe("#workspace-main");
    expect(document.getElementById("workspace-main")?.tagName).toBe("MAIN");

    const menuButton = screen.getByRole("button", { name: "Open navigation menu" });
    menuButton.focus();
    fireEvent.click(menuButton);
    expect(screen.getByRole("dialog", { name: "Workspace navigation" })).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Workspace navigation" })).toBeNull();
    expect(document.activeElement).toBe(menuButton);
  });

  test("MemberRosterPanel and MemberInvitationsPanel expose proper ids, names, autocomplete, and 44px controls", () => {
    render(
      <>
        <MemberRosterPanel
          initialMembers={[
            {
              membershipId: "mem-1",
              user: { id: "u-1", name: "Meera Kapoor", email: "meera@example.com" },
              role: "ADMIN",
              joinedAt: "2027-01-01T00:00:00.000Z",
            },
          ]}
          currentMembershipId="mem-1"
          currentRole="ADMIN"
          timeZone="Asia/Kolkata"
        />
        <MemberInvitationsPanel initialInvitations={[]} timeZone="Asia/Kolkata" embedded />
      </>,
    );

    const roleSelect = screen.getByLabelText("Role for Meera Kapoor");
    expect(roleSelect.getAttribute("id")).toBe("member-role-mem-1");
    expect(roleSelect.getAttribute("name")).toBe("member-role-mem-1");
    expect(roleSelect.className).toContain("min-h-[44px]");

    const emailInput = screen.getByLabelText(/Email address/i);
    expect(emailInput.getAttribute("autocomplete")).toBe("email");
    expect(emailInput.getAttribute("name")).toBe("email");
  });

  test("TasksManager inline status select exposes id, name, aria-label, and 44px height", () => {
    render(
      <TasksManager
        initialTasks={[
          {
            id: "task-1",
            title: "Confirm mandap flowers",
            description: null,
            status: "TODO",
            priority: "HIGH",
            dueDate: "2027-02-10",
            eventId: null,
            event: null,
            assignedMembershipId: null,
            assignee: null,
            completedAt: null,
            version: 1,
            createdAt: "2027-01-01T00:00:00.000Z",
            updatedAt: "2027-01-01T00:00:00.000Z",
          },
        ]}
        activeEvents={[]}
        members={[]}
        timeZone="Asia/Kolkata"
      />,
    );

    const statusSelect = screen.getByLabelText("Status for Confirm mandap flowers");
    expect(statusSelect.getAttribute("id")).toBe("task-status-task-1");
    expect(statusSelect.getAttribute("name")).toBe("task-status-task-1");
    expect(statusSelect.className).toContain("min-h-[44px]");
  });

  test("PhotosManager and GuestGalleryView file upload labels expose 44px targets and focus-visible rings", () => {
    const { container: orgContainer } = render(
      <PhotosManager
        initialPhotos={[]}
        initialPagination={{ nextCursor: null }}
        events={[]}
      />,
    );
    const orgLabel = orgContainer.querySelector('label:has(input[type="file"])');
    expect(orgLabel?.className).toContain("min-h-[44px]");
    expect(orgLabel?.className).toContain("has-[:focus-visible]:ring-2");

    cleanup();

    const { container: guestContainer } = render(
      <GuestGalleryView
        token="test-gallery-token-123456"
        metadata={{
          wedding: {
            brideName: "Meera",
            groomName: "Aarav",
            title: null,
            weddingDate: "2027-02-14",
            city: "Udaipur",
          },
          guestUploadsEnabled: true,
          events: [],
        }}
        initialPhotos={[]}
        initialPagination={{ nextCursor: null }}
      />,
    );
    const guestLabel = guestContainer.querySelector('label:has(input[type="file"])');
    expect(guestLabel?.className).toContain("min-h-[44px]");
    expect(guestLabel?.className).toContain("has-[:focus-visible]:ring-2");
  });
});
