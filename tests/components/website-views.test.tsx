import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { PublicWebsiteView } from "../../src/components/website/public-website-view";
import { WebsiteSettingsManager } from "../../src/components/website/website-settings-manager";
import type { PublicWeddingWebsiteData } from "../../src/modules/website/service";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_WEBSITE: PublicWeddingWebsiteData = {
  slug: "meera-aarav-14022027",
  brideName: "Meera",
  groomName: "Aarav",
  title: "Aarav & Meera",
  description: null,
  weddingDate: "2027-02-14",
  timeZone: "Asia/Kolkata",
  location: "Udaipur, Rajasthan, India",
  theme: "CLASSIC",
  welcomeMessage: "Join us by the lake.",
  coverImageUrl: null,
  events: [
    {
      name: "Sangeet",
      startsAt: "2027-02-13T13:30:00.000Z",
      endsAt: null,
      venueName: "Mor Chowk",
      address: null,
      dressCode: "Festive Indian",
      description: null,
      coverImageUrl: null,
    },
  ],
  gallery: { enabled: false },
  livestream: { enabled: false, youtubeUrl: null, embedUrl: null },
};

describe("PublicWebsiteView themes", () => {
  test.each(["CLASSIC", "MINIMAL", "MODERN"] as const)(
    "renders %s theme cleanly with active event schedule",
    (theme) => {
      const { container } = render(
        <PublicWebsiteView website={{ ...SAMPLE_WEBSITE, theme }} />,
      );
      expect(container.querySelector(`[data-theme="${theme}"]`)).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Aarav & Meera" })).toBeTruthy();
      expect(screen.getByText("Join us by the lake.")).toBeTruthy();
      expect(screen.getByText("Sangeet")).toBeTruthy();
      expect(screen.getByText(/13 February 2027/)).toBeTruthy();
    },
  );
});

describe("WebsiteSettingsManager", () => {
  test("switches theme, previews draft, and publishes website settings", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            slug: "meera-aarav-14022027",
            theme: "MODERN",
            isPublished: true,
            welcomeMessage: "Welcome family!",
            publicUrl: "https://mydreamwedding.example/w/meera-aarav-14022027",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <WebsiteSettingsManager
        initialSettings={{
          slug: "meera-aarav-14022027",
          theme: "CLASSIC",
          isPublished: false,
          welcomeMessage: "Join us by the lake.",
          publicUrl: "https://mydreamwedding.example/w/meera-aarav-14022027",
        }}
        initialPreview={SAMPLE_WEBSITE}
      />,
    );

    expect(screen.getByText("Unpublished")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Modern/ }));
    fireEvent.click(screen.getByRole("button", { name: "Preview Website" }));
    expect(screen.getByText("Live Preview (MODERN)")).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Welcome message/), {
      target: { value: "Welcome family!" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /Publish wedding website/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save Website Settings" }));

    await waitFor(() => {
      expect(screen.getByText("Published")).toBeTruthy();
      expect(screen.getByRole("link", { name: "Open Live Site" })).toBeTruthy();
    });

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      theme: "MODERN",
      welcomeMessage: "Welcome family!",
      isPublished: true,
    });
  });
});
