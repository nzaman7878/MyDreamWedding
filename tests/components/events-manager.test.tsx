import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { EventsManager } from "../../src/components/events/events-manager";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EventsManager", () => {
  test("creates a ceremony from preset shortcut and formats local Asia/Kolkata time", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            id: "ev-1",
            name: "Mehendi",
            type: "MEHENDI",
            startsAt: "2027-02-12T08:30:00.000Z", // 2:00 PM IST
            endsAt: "2027-02-12T12:30:00.000Z", // 6:00 PM IST
            venueName: "Zenana Mahal",
            address: null,
            description: null,
            dressCode: null,
            archivedAt: null,
            updatedAt: "2026-12-26T10:00:00.000Z",
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <EventsManager
        initialEvents={[]}
        defaultWeddingDate="2027-02-14"
        timeZone="Asia/Kolkata"
      />,
    );

    expect(screen.getByText("No ceremonies scheduled yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add Mehendi" }));

    fireEvent.change(screen.getByLabelText(/Start date/), { target: { value: "2027-02-12" } });
    fireEvent.change(screen.getByLabelText(/Start time/), { target: { value: "14:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Event" }));

    await waitFor(() => {
      expect(screen.getByText('Added "Mehendi".')).toBeTruthy();
      expect(screen.getByText(/12 February 2027 · 2:00 PM – 6:00 PM/)).toBeTruthy();
    });
  });

  test("toggles archived visibility and handles archive confirmation", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                id: "ev-1",
                name: "Sangeet",
                type: "SANGEET",
                startsAt: "2027-02-13T13:30:00.000Z",
                endsAt: null,
                venueName: null,
                address: null,
                description: null,
                dressCode: null,
                archivedAt: "2026-12-26T12:00:00.000Z",
                updatedAt: "2026-12-26T12:00:00.000Z",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <EventsManager
        initialEvents={[
          {
            id: "ev-1",
            name: "Sangeet",
            type: "SANGEET",
            startsAt: "2027-02-13T13:30:00.000Z",
            endsAt: null,
            venueName: null,
            address: null,
            description: null,
            dressCode: null,
            archivedAt: null,
            updatedAt: "2026-12-26T10:00:00.000Z",
          },
        ]}
        defaultWeddingDate="2027-02-14"
        timeZone="Asia/Kolkata"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Archive" }));

    await waitFor(() => {
      expect(screen.getByText('Archived "Sangeet".')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Show Archived" }));
    await waitFor(() => {
      expect(screen.getByText("Archived")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Edit Event" })).toBeNull();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("shows an alert warning with exact linked guest count when archiving an invited event", () => {
    render(
      <EventsManager
        initialEvents={[
          {
            id: "ev-1",
            name: "Mehendi",
            type: "MEHENDI",
            startsAt: "2027-02-12T08:30:00.000Z",
            endsAt: null,
            venueName: null,
            address: null,
            description: null,
            dressCode: null,
            archivedAt: null,
            updatedAt: "2026-12-26T10:00:00.000Z",
            invitedGuestCount: 3,
          },
        ]}
        defaultWeddingDate="2027-02-14"
        timeZone="Asia/Kolkata"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    const warning = screen.getByRole("alert");
    expect(warning.textContent).toContain(
      "3 guest invitations are linked to this event. Archiving hides it from future invitations.",
    );
  });
});
