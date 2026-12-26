import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { WeddingSettingsForm } from "../../src/components/wedding/wedding-settings-form";
import type { WeddingDetails } from "../../src/modules/wedding/service";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const INITIAL_WEDDING: WeddingDetails = {
  id: "wed-1",
  brideName: "Meera",
  groomName: "Aarav",
  title: "Aarav & Meera",
  description: "Join our celebration.",
  weddingDate: "2027-02-14",
  timeZone: "Asia/Kolkata",
  location: {
    formattedAddress: "Udaipur, Rajasthan, India",
    city: "Udaipur",
    state: "Rajasthan",
    country: "India",
    latitude: 24.5854,
    longitude: 73.7125,
    googlePlaceId: null,
  },
  website: {
    slug: "meera-aarav-14022027",
    theme: "CLASSIC",
    isPublished: false,
    welcomeMessage: null,
  },
  gallery: {
    isEnabled: false,
    guestUploadsEnabled: false,
  },
  livestream: {
    youtubeUrl: null,
    isEnabled: false,
  },
};

describe("WeddingSettingsForm", () => {
  test("saves edits via PATCH /api/wedding and shows stable slug and role badge", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            ...INITIAL_WEDDING,
            location: { ...INITIAL_WEDDING.location, city: "Jaipur" },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<WeddingSettingsForm initialWedding={INITIAL_WEDDING} role="MANAGER" />);
    expect(screen.getByText("Manager")).toBeTruthy();
    expect(screen.getByText("/w/meera-aarav-14022027")).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Wedding city/), { target: { value: "Jaipur" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Wedding Details" }));

    await waitFor(() => {
      expect(screen.getByText("Wedding details saved.")).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/wedding",
      expect.objectContaining({ method: "PATCH" }),
    );
    expect((screen.getByLabelText(/Wedding city/) as HTMLInputElement).value).toBe("Jaipur");
  });

  test("preserves user input and displays error alert when save fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid request data",
            details: { "location.city": "Wedding city is required" },
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<WeddingSettingsForm initialWedding={INITIAL_WEDDING} role="ADMIN" />);
    fireEvent.change(screen.getByLabelText(/Wedding city/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Wedding Details" }));

    expect(await screen.findByText("Wedding city is required")).toBeTruthy();
    expect(screen.getByText("Admin")).toBeTruthy();
  });
});
