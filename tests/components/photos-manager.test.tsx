import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { PhotosManager } from "../../src/components/photos/photos-manager";
import type { PhotoAlbumItem } from "../../src/modules/photos/service";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_PHOTO: PhotoAlbumItem = {
  id: "ph-1",
  eventId: "ev-1",
  eventName: "Mehendi",
  eventArchived: true,
  uploadedByType: "MEMBER",
  uploadedByName: null,
  originalFilename: "mehendi-01.jpg",
  contentType: "image/jpeg",
  sizeBytes: 25_000,
  width: 1200,
  height: 800,
  thumbnailUrl: "https://ik.imagekit.io/test/tr:w-600/p1.jpg?ik-t=9999999999&ik-s=sig",
  viewUrl: "https://ik.imagekit.io/test/tr:w-1600/p1.jpg?ik-t=9999999999&ik-s=sig",
  createdAt: "2027-02-12T10:00:00.000Z",
};

describe("PhotosManager", () => {
  test("filters albums, opens lightbox with Escape dismissal, and prepares signed download", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            downloadUrl: "https://ik.imagekit.io/test/p1.jpg?ik-attachment=true&ik-t=1&ik-s=s",
            fileName: "mehendi-01.jpg",
            expiresAt: "2027-02-12T10:15:00.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(
      <PhotosManager
        initialPhotos={[SAMPLE_PHOTO]}
        initialPagination={{ nextCursor: null }}
        events={[{ id: "ev-1", name: "Mehendi", archived: true }]}
      />,
    );

    expect(screen.getByRole("button", { name: "Mehendi (archived)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "mehendi-01.jpg" }));

    expect(screen.getByRole("dialog", { name: "mehendi-01.jpg" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/photos/ph-1/download");
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "mehendi-01.jpg" })).toBeNull();
  });

  test("continues sequential uploads when one file has an invalid type", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              photoId: "ph-2",
              publicKey: "pub",
              uploadUrl: "https://upload.imagekit.io/api/v1/files/upload",
              token: "tok",
              expire: 9999999999,
              signature: "sig",
              folder: "/weddings/w/staging/photos",
              fileName: "ok.jpg",
              isPrivateFile: true,
            },
          }),
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ fileId: "ik_ok" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: "ph-2" } }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [SAMPLE_PHOTO], pagination: { nextCursor: null } }),
          { status: 200 },
        ),
      );

    const { container } = render(
      <PhotosManager
        initialPhotos={[]}
        initialPagination={{ nextCursor: null }}
        events={[]}
      />,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const badFile = new File(["gif"], "bad.gif", { type: "image/gif" });
    const goodFile = new File(["jpg"], "good.jpg", { type: "image/jpeg" });

    fireEvent.change(fileInput, { target: { files: [badFile, goodFile] } });

    await waitFor(() => {
      expect(screen.getByText("Failed")).toBeTruthy();
      expect(screen.getByText("Ready")).toBeTruthy();
    });
  });

  test("confirms photo deletion inline, preserves photo on retryable failure, and removes it on retry", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "EXTERNAL_PROVIDER_ERROR",
              message: "Unable to delete image from storage right now.",
            },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    render(
      <PhotosManager
        initialPhotos={[SAMPLE_PHOTO]}
        initialPagination={{ nextCursor: null }}
        events={[{ id: "ev-1", name: "Mehendi", archived: true }]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "mehendi-01.jpg" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete Photo" }));

    expect(screen.getByRole("region", { name: "Confirm photo deletion" })).toBeTruthy();

    // First Escape cancels confirmation without closing lightbox
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Confirm photo deletion" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "mehendi-01.jpg" })).toBeTruthy();

    // Re-open confirmation and trigger retryable storage failure
    fireEvent.click(screen.getByRole("button", { name: "Delete Photo" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(
        screen.getByText("Unable to delete image from storage right now."),
      ).toBeTruthy();
      expect(screen.getByRole("button", { name: "Retry Delete" })).toBeTruthy();
    });
    expect(screen.getByRole("dialog", { name: "mehendi-01.jpg" })).toBeTruthy();

    // Retry succeeds -> photo removed, lightbox closed, empty state rendered
    fireEvent.click(screen.getByRole("button", { name: "Retry Delete" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/photos/ph-1", { method: "DELETE" });
      expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/photos/ph-1", { method: "DELETE" });
      expect(screen.queryByRole("dialog", { name: "mehendi-01.jpg" })).toBeNull();
      expect(screen.getByText("No photos in this album yet")).toBeTruthy();
    });
  });
});
