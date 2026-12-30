import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { TasksManager } from "../../src/components/tasks/tasks-manager";
import type { TaskSummary } from "../../src/modules/tasks/service";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const FORMER_MEMBER_TASK: TaskSummary = {
  id: "task-1",
  title: "Confirm decorator quote",
  description: "Check floral inclusions",
  assignedMembershipId: "old-mem",
  assignee: {
    membershipId: "old-mem",
    name: "Former member",
    role: null,
    isFormerMember: true,
  },
  eventId: "ev-arch",
  event: {
    id: "ev-arch",
    name: "Mehendi",
    archivedAt: "2026-12-20T00:00:00.000Z",
  },
  dueDate: "2027-02-10T00:00:00.000Z",
  priority: "HIGH",
  status: "TODO",
  completedAt: null,
  version: 0,
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
};

describe("TasksManager", () => {
  test("displays Former member and archived event, updates status, and deletes after confirm", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              ...FORMER_MEMBER_TASK,
              status: "COMPLETED",
              completedAt: "2026-12-27T12:00:00.000Z",
              version: 1,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }));

    render(
      <TasksManager
        initialTasks={[FORMER_MEMBER_TASK]}
        members={[{ membershipId: "m-1", name: "Meera Kapoor", role: "ADMIN" }]}
        activeEvents={[{ id: "ev-1", name: "Sangeet" }]}
        timeZone="Asia/Kolkata"
      />,
    );

    expect(screen.getByText("Former member")).toBeTruthy();
    expect(screen.getByText("Mehendi (archived)")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Status for Confirm decorator quote"), {
      target: { value: "COMPLETED" },
    });
    await waitFor(() => {
      expect(screen.getByText('Updated status for "Confirm decorator quote".')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delete" }));
    await waitFor(() => {
      expect(screen.getByText('Deleted "Confirm decorator quote".')).toBeTruthy();
      expect(screen.getByText("No tasks added yet")).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("switches task views and reverts inline status update on conflict with reload recovery", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "CONFLICT",
              message: "This task was updated by someone else. Reload and try again.",
            },
          }),
          { status: 409, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <TasksManager
        initialTasks={[FORMER_MEMBER_TASK]}
        members={[{ membershipId: "m-1", name: "Meera Kapoor", role: "ADMIN" }]}
        activeEvents={[{ id: "ev-1", name: "Sangeet" }]}
        timeZone="Asia/Kolkata"
      />,
    );

    const statusSelect = screen.getByLabelText(
      "Status for Confirm decorator quote",
    ) as HTMLSelectElement;
    fireEvent.change(statusSelect, { target: { value: "COMPLETED" } });

    expect(
      await screen.findByText("This task was updated by someone else. Reload and try again."),
    ).toBeTruthy();
    // Must revert back to TODO after failed update.
    expect(statusSelect.value).toBe("TODO");
    expect(screen.getByRole("button", { name: "Reload Tasks" })).toBeTruthy();

    const view = screen.getByRole("button", { name: "My Tasks", pressed: false });
    fireEvent.click(view);
    await screen.findByRole("button", { name: "My Tasks", pressed: true });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/tasks?page=1&limit=20&mine=true");
      expect(screen.getByText("No matching tasks")).toBeTruthy();
    });
  });
});
