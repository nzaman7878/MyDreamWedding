import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { GalleryQrManager } from "../../src/components/photos/gallery-qr-manager";
import type { GallerySettingsData } from "../../src/modules/gallery/service";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const INITIAL_SETTINGS: GallerySettingsData = {
  isEnabled: false,
  guestUploadsEnabled: false,
  galleryUrl: "https://mydreamwedding.example/gallery/initial-token-abc",
  sharePath: "/gallery/initial-token-abc",
};

describe("GalleryQrManager", () => {
  test("updates access flags, copies link, and confirms link rotation", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              ...INITIAL_SETTINGS,
              isEnabled: true,
              guestUploadsEnabled: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              isEnabled: true,
              guestUploadsEnabled: true,
              galleryUrl: "https://mydreamwedding.example/gallery/rotated-token-xyz",
              sharePath: "/gallery/rotated-token-xyz",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <GalleryQrManager
        weddingTitle="Aarav & Meera"
        weddingDateLabel="14 February 2027"
        cityLabel="Udaipur"
        initialSettings={INITIAL_SETTINGS}
      />,
    );

    expect(screen.getByText("Disabled")).toBeTruthy();
    const viewCheckbox = screen.getByLabelText(/Enable guest gallery viewing/i) as HTMLInputElement;
    const uploadCheckbox = screen.getByLabelText(/Allow guest photo uploads/i) as HTMLInputElement;
    expect(uploadCheckbox.disabled).toBe(true);

    fireEvent.click(viewCheckbox);
    expect(uploadCheckbox.disabled).toBe(false);
    fireEvent.click(uploadCheckbox);
    fireEvent.click(screen.getByRole("button", { name: "Save Gallery Settings" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/wedding/gallery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isEnabled: true, guestUploadsEnabled: true }),
      });
      expect(screen.getByText("Active")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Copy Link" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(INITIAL_SETTINGS.galleryUrl);
    });

    // Rotate requires inline confirmation
    fireEvent.click(screen.getByRole("button", { name: "Rotate Share Link" }));
    expect(screen.getByRole("region", { name: "Confirm link rotation" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Rotation" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/wedding/gallery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rotateToken: true }),
      });
      const input = screen.getByLabelText("Private gallery share link") as HTMLInputElement;
      expect(input.value).toBe("https://mydreamwedding.example/gallery/rotated-token-xyz");
    });
  });
});
