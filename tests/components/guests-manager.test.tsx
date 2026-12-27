import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { GuestsManager } from "../../src/components/guests/guests-manager";
import type { GuestSummary } from "../../src/modules/guests/service";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_GUEST: GuestSummary = {
  id: "guest-1",
  name: "Vikram Patel",
  email: "vikram@example.com",
  phone: "+91 98765 43210",
  maxGuests: 4,
  invitedEventIds: ["ev-1"],
  invitedEvents: [
    {
      id: "ev-1",
      name: "Mehendi",
      startsAt: "2027-02-12T08:30:00.000Z",
      archivedAt: null,
    },
  ],
  notes: null,
  invitationSentAt: null,
  lastReminderSentAt: null,
  reminderCount: 0,
  rsvpStatus: "ATTENDING",
  attendingCount: 3,
  rsvpUpdatedAt: "2026-12-26T10:00:00.000Z",
  version: 0,
  createdAt: "2026-12-26T09:00:00.000Z",
  updatedAt: "2026-12-26T10:00:00.000Z",
};

describe("GuestsManager", () => {
  test("creates a guest with selected event checkboxes and refreshes the directory", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: SAMPLE_GUEST }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [SAMPLE_GUEST],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <GuestsManager
        initialGuests={[]}
        initialPagination={{ page: 1, limit: 20, total: 0, totalPages: 1 }}
        activeEvents={[
          { id: "ev-1", name: "Mehendi" },
          { id: "ev-2", name: "Sangeet" },
        ]}
      />,
    );

    expect(screen.getByText("No guests added yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add Guest" }));

    fireEvent.change(screen.getByLabelText(/Guest \/ household name/), {
      target: { value: "Vikram Patel" },
    });
    fireEvent.change(screen.getByLabelText(/Maximum guests allowed/), {
      target: { value: "4" },
    });
    fireEvent.change(screen.getByLabelText(/Email address/), {
      target: { value: "vikram@example.com" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Mehendi" }));
    fireEvent.click(screen.getByRole("button", { name: "Save Guest" }));

    await waitFor(() => {
      expect(screen.getByText('Added "Vikram Patel".')).toBeTruthy();
      expect(screen.getByText("Attending (3)")).toBeTruthy();
      expect(screen.getByRole("cell", { name: "Mehendi" })).toBeTruthy();
    });

    const postBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(postBody).toMatchObject({
      name: "Vikram Patel",
      maxGuests: 4,
      invitedEventIds: ["ev-1"],
    });
  });

  test("filters via search and confirms permanent hard delete with invite-link warning", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [SAMPLE_GUEST],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    render(
      <GuestsManager
        initialGuests={[SAMPLE_GUEST]}
        initialPagination={{ page: 1, limit: 20, total: 1, totalPages: 1 }}
        activeEvents={[{ id: "ev-1", name: "Mehendi" }]}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Search guests/), {
      target: { value: "Vikram" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain("search=Vikram");
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Invalidates invite link.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(screen.getByText('Deleted "Vikram Patel".')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/guests/guest-1");
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ method: "DELETE" });
  });
});
