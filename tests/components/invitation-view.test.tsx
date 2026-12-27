import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import {
  InvitationUnavailableView,
  InvitationView,
} from "../../src/components/invitations/invitation-view";

afterEach(() => {
  cleanup();
});

describe("InvitationView", () => {
  test("renders couple names, guest capacity, active invited events, and read-only RSVP status", () => {
    render(
      <InvitationView
        invitation={{
          guest: {
            name: "Vikram Patel",
            maxGuests: 4,
            rsvpStatus: "ATTENDING",
            attendingCount: 3,
          },
          wedding: {
            brideName: "Meera",
            groomName: "Aarav",
            title: "Our celebration in Udaipur",
            weddingDate: "2027-02-14",
            timeZone: "Asia/Kolkata",
            location: "City Palace, Udaipur, Rajasthan, India",
          },
          events: [
            {
              name: "Sangeet",
              startsAt: "2027-02-13T13:30:00.000Z", // 7:00 PM IST
              endsAt: "2027-02-13T17:30:00.000Z", // 11:00 PM IST
              venueName: "Mor Chowk",
              address: "City Palace Complex",
              dressCode: "Festive Indian",
              description: "An evening of music and dancing.",
            },
          ],
        }}
      />,
    );

    expect(screen.getByRole("heading", { name: /Aarav & Meera/ })).toBeTruthy();
    expect(screen.getByText("Vikram Patel")).toBeTruthy();
    expect(screen.getByText("Reserved for up to 4 guests")).toBeTruthy();
    expect(screen.getByText("Sangeet")).toBeTruthy();
    expect(screen.getByText(/13 February 2027 · 7:00 PM – 11:00 PM/)).toBeTruthy();
    expect(screen.getByText("Mor Chowk, City Palace Complex")).toBeTruthy();
    expect(screen.getByText("Attending (3)")).toBeTruthy();
    expect(screen.getByText("Online RSVP confirmation opens soon.")).toBeTruthy();
  });

  test("renders empty events message when no active ceremonies remain", () => {
    render(
      <InvitationView
        invitation={{
          guest: {
            name: "Ananya Patel",
            maxGuests: 1,
            rsvpStatus: "PENDING",
            attendingCount: null,
          },
          wedding: {
            brideName: "Meera",
            groomName: "Aarav",
            title: null,
            weddingDate: "2027-02-14",
            timeZone: "Asia/Kolkata",
            location: null,
          },
          events: [],
        }}
      />,
    );

    expect(screen.getByText("Reserved for 1 guest")).toBeTruthy();
    expect(screen.getByText("Event details will be shared shortly.")).toBeTruthy();
    expect(screen.getByText("Pending")).toBeTruthy();
  });

  test("renders generic unavailable state", () => {
    render(<InvitationUnavailableView />);
    expect(screen.getByRole("heading", { name: "Invitation unavailable" })).toBeTruthy();
    expect(screen.getByText("This invitation link is invalid or unavailable.")).toBeTruthy();
  });
});
