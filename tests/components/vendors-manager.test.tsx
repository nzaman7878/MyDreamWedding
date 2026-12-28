import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { VendorsManager } from "../../src/components/vendors/vendors-manager";
import type { VendorSummary } from "../../src/modules/vendors/service";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_VENDOR: VendorSummary = {
  id: "v-1",
  name: "Pixel Photography",
  category: "PHOTOGRAPHER",
  contactPerson: "Rohit Verma",
  phone: "+91 98765 43210",
  email: "rohit@pixel.example",
  address: null,
  website: "https://pixel.example/",
  totalAgreedCostPaise: 20_000_050,
  eventIds: ["ev-1"],
  events: [{ id: "ev-1", name: "Sangeet", archivedAt: null }],
  notes: null,
  source: "MANUAL",
  googlePlaceId: null,
  archivedAt: null,
  createdAt: "2026-12-27T10:00:00.000Z",
  updatedAt: "2026-12-27T10:00:00.000Z",
};

describe("VendorsManager", () => {
  test("creates a vendor converting decimal INR input into exact integer paise", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: SAMPLE_VENDOR }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [SAMPLE_VENDOR],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <VendorsManager
        initialVendors={[]}
        initialPagination={{ page: 1, limit: 20, total: 0, totalPages: 1 }}
        activeEvents={[{ id: "ev-1", name: "Sangeet" }]}
      />,
    );

    expect(screen.getByText("No vendors added yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add Vendor" }));

    fireEvent.change(screen.getByLabelText(/Vendor name/), {
      target: { value: "Pixel Photography" },
    });
    fireEvent.change(screen.getByLabelText(/Category/, { selector: 'select[name="category"]' }), {
      target: { value: "PHOTOGRAPHER" },
    });
    fireEvent.change(screen.getByLabelText(/Agreed cost in INR/), {
      target: { value: "200000.50" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Sangeet" }));
    fireEvent.click(screen.getByRole("button", { name: "Save Vendor" }));

    await waitFor(() => {
      expect(screen.getByText('Added "Pixel Photography".')).toBeTruthy();
      expect(screen.getByText("₹2,00,000.50")).toBeTruthy();
    });

    const postBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(postBody).toMatchObject({
      name: "Pixel Photography",
      category: "PHOTOGRAPHER",
      totalAgreedCostPaise: 20_000_050,
      eventIds: ["ev-1"],
    });
  });

  test("toggles archived vendors as read-only and confirms archiving", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ ...SAMPLE_VENDOR, archivedAt: "2026-12-27T12:00:00.000Z" }],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <VendorsManager
        initialVendors={[SAMPLE_VENDOR]}
        initialPagination={{ page: 1, limit: 20, total: 1, totalPages: 1 }}
        activeEvents={[{ id: "ev-1", name: "Sangeet" }]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    expect(screen.getByText("Preserves expense history.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm Archive" }));

    await waitFor(() => {
      expect(screen.getByText('Archived "Pixel Photography".')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Show Archived" }));
    await waitFor(() => {
      expect(screen.getByText("Archived")).toBeTruthy();
      expect(screen.getByText("Read-only")).toBeTruthy();
    });
    expect(String(fetchMock.mock.calls[2]?.[0])).toContain("includeArchived=true");
  });
});
