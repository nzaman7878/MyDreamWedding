import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { RsvpForm } from "../../src/components/invitations/rsvp-form";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("RsvpForm", () => {
  test("confirms attending RSVP and switches to Update RSVP", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            status: "ATTENDING",
            attendingCount: 3,
            updatedAt: "2026-12-27T12:00:00.000Z",
            version: 1,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <RsvpForm
        token="validtoken1234567890"
        initialGuest={{
          name: "Vikram Patel",
          maxGuests: 4,
          rsvpStatus: "PENDING",
          attendingCount: null,
          version: 0,
        }}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Number of guests attending/), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm RSVP" }));

    await waitFor(() => {
      expect(screen.getByText("Attending (3)")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Update RSVP" })).toBeTruthy();
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      status: "ATTENDING",
      attendingCount: 3,
      expectedVersion: 0,
    });
  });

  test("refreshes capacity on PARTY_SIZE_CHANGED while keeping the guest draft intact", async () => {
    const onCapacityChange = vi.fn();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "PARTY_SIZE_CHANGED",
              message: "Your reserved party size is now up to 2 guests.",
              details: { attendingCount: "Enter a number between 1 and 2" },
            },
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              guest: {
                name: "Vikram Patel",
                maxGuests: 2,
                rsvpStatus: "PENDING",
                attendingCount: null,
                version: 1,
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <RsvpForm
        token="validtoken1234567890"
        initialGuest={{
          name: "Vikram Patel",
          maxGuests: 4,
          rsvpStatus: "PENDING",
          attendingCount: null,
          version: 0,
        }}
        onCapacityChange={onCapacityChange}
      />,
    );

    const input = screen.getByLabelText(/Number of guests attending/) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm RSVP" }));

    await waitFor(() => {
      expect(screen.getByText("Your reserved party size is now up to 2 guests.")).toBeTruthy();
      expect(onCapacityChange).toHaveBeenCalledWith(2);
    });
    // Draft stays at "3" so guest can review and adjust
    expect(input.value).toBe("3");
  });

  test("submits attendingCount 0 when Unable to Attend is selected", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            status: "NOT_ATTENDING",
            attendingCount: 0,
            updatedAt: "2026-12-27T12:00:00.000Z",
            version: 1,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <RsvpForm
        token="validtoken1234567890"
        initialGuest={{
          name: "Ananya Patel",
          maxGuests: 2,
          rsvpStatus: "PENDING",
          attendingCount: null,
          version: 0,
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Unable to Attend" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm RSVP" }));

    await waitFor(() => {
      expect(screen.getByText("Not Attending")).toBeTruthy();
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      status: "NOT_ATTENDING",
      attendingCount: 0,
      expectedVersion: 0,
    });
  });
});
