import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { GuestGalleryView } from "../../src/components/gallery/guest-gallery-view";
import type { PublicGalleryMetadata, PublicGalleryPhotoItem } from "../../src/modules/gallery/service";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const METADATA: PublicGalleryMetadata = {
  wedding: {
    brideName: "Meera",
    groomName: "Aarav",
    title: null,
    weddingDate: "2027-02-14",
    city: "Udaipur",
  },
  guestUploadsEnabled: false,
  events: [{ id: "ev-1", name: "Mehendi", type: "MEHENDI" }],
};

const PHOTO_1: PublicGalleryPhotoItem = {
  id: "ph-1",
  eventId: "ev-1",
  eventName: "Mehendi",
  width: 1200,
  height: 800,
  thumbnailUrl: "https://ik.imagekit.io/test/tr:w-600/p1.jpg?ik-t=1&ik-s=a",
  viewUrl: "https://ik.imagekit.io/test/tr:w-1600/p1.jpg?ik-t=1&ik-s=b",
  createdAt: "2027-02-12T10:00:00.000Z",
};

const PHOTO_2: PublicGalleryPhotoItem = {
  id: "ph-2",
  eventId: null,
  eventName: null,
  width: 1200,
  height: 800,
  thumbnailUrl: "https://ik.imagekit.io/test/tr:w-600/p2.jpg?ik-t=1&ik-s=c",
  viewUrl: "https://ik.imagekit.io/test/tr:w-1600/p2.jpg?ik-t=1&ik-s=d",
  createdAt: "2027-02-12T09:00:00.000Z",
};

describe("GuestGalleryView", () => {
  test("filters by event, paginates with cursor, and opens/closes read-only lightbox", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [PHOTO_2], pagination: { nextCursor: null } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [PHOTO_1], pagination: { nextCursor: null } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <GuestGalleryView
        token="test-gallery-token-123456"
        metadata={METADATA}
        initialPhotos={[PHOTO_1]}
        initialPagination={{ nextCursor: "cur-1" }}
      />,
    );

    expect(screen.getByText("Aarav & Meera")).toBeTruthy();

    // Load more appends page 2
    fireEvent.click(screen.getByRole("button", { name: "Load More Photos" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        "/api/public/gallery/test-gallery-token-123456/photos?limit=24&cursor=cur-1",
      );
      expect(screen.getByRole("button", { name: "View Wedding Memories photo 2" })).toBeTruthy();
    });

    // Event filter queries eventId
    fireEvent.click(screen.getByRole("button", { name: "Mehendi" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        "/api/public/gallery/test-gallery-token-123456/photos?limit=24&eventId=ev-1",
      );
    });

    // Lightbox is read-only (no Delete / Download buttons) and dismisses with Escape
    fireEvent.click(screen.getByRole("button", { name: "View Mehendi photo 1" }));
    expect(screen.getByRole("dialog", { name: "Mehendi" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete Photo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Mehendi" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Share your wedding photos" })).toBeNull();
  });

  test("uploads guest photo sequentially when guest uploads are enabled", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              photoId: "ph-g1",
              publicKey: "pub",
              uploadUrl: "https://upload.imagekit.io/api/v1/files/upload",
              token: "tok",
              expire: 9999999999,
              signature: "sig",
              folder: "/weddings/w/staging/photos",
              fileName: "g1.jpg",
              isPrivateFile: true,
            },
          }),
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ fileId: "ik_g1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: PHOTO_1 }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [PHOTO_1], pagination: { nextCursor: null } }),
          { status: 200 },
        ),
      );

    const { container } = render(
      <GuestGalleryView
        token="test-gallery-token-123456"
        metadata={{ ...METADATA, guestUploadsEnabled: true }}
        initialPhotos={[]}
        initialPagination={{ nextCursor: null }}
      />,
    );

    fireEvent.change(screen.getByLabelText("Your name (optional)"), {
      target: { value: "Rohan Sharma" },
    });
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["jpg"], "dance.jpg", { type: "image/jpeg" })] },
    });

    await waitFor(() => {
      expect(screen.getByText("Added")).toBeTruthy();
      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        "/api/public/gallery/test-gallery-token-123456/upload-url",
        expect.objectContaining({ method: "POST" }),
      );
      expect(fetchMock).toHaveBeenNthCalledWith(
        3,
        "/api/public/gallery/test-gallery-token-123456/confirm",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });
});
