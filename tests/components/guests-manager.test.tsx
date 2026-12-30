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
  test("reopens failed deliveries from persistent history", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ data: [{ batchId: "past", type: "GUEST_INVITATION",
        createdAt: SAMPLE_GUEST.createdAt, total: 3, failed: 1 }], pagination: { totalPages: 1 } }))
      .mockResolvedValueOnce(Response.json({ data: { failed: 1, completed: true } }));
    render(<GuestsManager initialGuests={[]} activeEvents={[]}
      initialPagination={{ page: 1, limit: 20, total: 0, totalPages: 0 }} />);
    fireEvent.click(screen.getByText(/Invitations & reminders/));
    fireEvent.click(screen.getByText("View campaign history"));
    fireEvent.click(await screen.findByText(/3 emails · 1 failed/));
    expect(await screen.findByText(/Retry Failed/)).toBeTruthy();
  });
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

    fireEvent.click(screen.getByText(/More/));
    fireEvent.click(screen.getByRole("button", { name: "Delete Vikram Patel" }));
    expect(screen.getByText("Invalidates invite link.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delete for Vikram Patel" }));

    await waitFor(() => {
      expect(screen.getByText('Deleted "Vikram Patel".')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/guests/guest-1");
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ method: "DELETE" });
  });

  test("loads private share link, handles copy fallback, and exposes manual WhatsApp share link", async () => {
    const shareUrl = "https://mydreamwedding.example/invite/abc123tokenvalue";
    const whatsappUrl = "https://wa.me/?text=Namaste%20Vikram";
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            url: shareUrl,
            whatsappText: "Namaste Vikram",
            whatsappUrl,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    // jsdom does not implement the native dialog lifecycle.
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValueOnce(new Error("Denied")) },
      configurable: true,
    });

    render(
      <GuestsManager
        initialGuests={[SAMPLE_GUEST]}
        initialPagination={{ page: 1, limit: 20, total: 1, totalPages: 1 }}
        activeEvents={[{ id: "ev-1", name: "Mehendi" }]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Share invitation for Vikram Patel" }));

    await waitFor(() => {
      expect(screen.getByText("Share invitation for Vikram Patel")).toBeTruthy();
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/guests/guest-1/invitation-link");
    const linkInput = screen.getByLabelText("Private invitation link") as HTMLInputElement;
    expect(screen.getByRole("dialog", { name: /Share invitation/ })).toBeTruthy();
    expect(linkInput.value).toBe(shareUrl);
    expect(linkInput.readOnly).toBe(true);

    const waLink = screen.getByRole("link", { name: "Share on WhatsApp" });
    expect(waLink.getAttribute("href")).toBe(whatsappUrl);
    expect(waLink.getAttribute("rel")).toBe("noopener noreferrer");

    const openLink = screen.getByRole("link", { name: "Open Invitation" });
    expect(openLink.getAttribute("href")).toBe(shareUrl);

    fireEvent.click(screen.getByRole("button", { name: "Copy Link" }));
    await waitFor(() => {
      expect(
        screen.getByText("Copy is unavailable here. Select the link above to copy it manually."),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Share invitation for Vikram Patel")).toBeNull();
  });

  test("queues bulk invitations, displays mixed batch progress, and retries failed recipients", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              batchId: "batch_abc123",
              jobsCreated: 2,
              skippedMissingEmail: 1,
              skippedIneligible: 0,
              skippedDuplicate: 0,
            },
          }),
          { status: 202, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              batchId: "batch_abc123",
              total: 2,
              pending: 0,
              processing: 0,
              sent: 1,
              failed: 1,
              cancelled: 0,
              completed: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              retriedCount: 1,
              batch: {
                batchId: "batch_abc123",
                total: 2,
                pending: 1,
                processing: 0,
                sent: 1,
                failed: 0,
                cancelled: 0,
                completed: false,
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <GuestsManager
        initialGuests={[SAMPLE_GUEST]}
        initialPagination={{ page: 1, limit: 20, total: 1, totalPages: 1 }}
        activeEvents={[{ id: "ev-1", name: "Mehendi" }]}
      />,
    );

    fireEvent.click(screen.getByText(/Invitations & reminders/));
    fireEvent.click(screen.getByRole("button", { name: "Send Invitations" }));

    await waitFor(() => {
      expect(screen.getByText("Invitation Campaign")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Retry Failed (1)" })).toBeTruthy();
      expect(screen.getByText(/1 skipped \(no email\)/)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry Failed (1)" }));

    await waitFor(() => {
      expect(screen.getByText("Queued 1 failed email for retry.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Retry Failed/ })).toBeNull();
    });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/guests/actions/send-invitations");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/email-batches/batch_abc123");
    expect(fetchMock.mock.calls[2]?.[0]).toBe("/api/email-batches/batch_abc123/retry-failed");
  });
});
