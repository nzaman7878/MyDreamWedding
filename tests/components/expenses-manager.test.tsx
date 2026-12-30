import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { VendorPicker } from "../../src/components/expenses/vendor-picker";
import { ExpensesManager } from "../../src/components/expenses/expenses-manager";
import { parseRupeesToPaise } from "../../src/lib/money";
import type { ExpenseSummary } from "../../src/modules/expenses/service";

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_EXPENSE: ExpenseSummary = {
  id: "exp-1",
  title: "Photographer advance",
  amountPaise: 5_000_075,
  currency: "INR",
  expenseDate: "2026-09-01",
  category: "PHOTOGRAPHY",
  eventId: "ev-1",
  event: { id: "ev-1", name: "Sangeet", archivedAt: null },
  vendorId: "v-1",
  vendor: { id: "v-1", name: "Pixel Photography", archivedAt: "2026-10-01T00:00:00.000Z" },
  notes: null,
  createdAt: "2026-09-01T10:00:00.000Z",
  updatedAt: "2026-09-01T10:00:00.000Z",
};

describe("money helper", () => {
  test("converts fractional INR strings cleanly and rejects invalid precision", () => {
    expect(parseRupeesToPaise("19.99")).toEqual({ ok: true, value: 1999 });
    expect(parseRupeesToPaise("1234.5")).toEqual({ ok: true, value: 123450 });
    expect(parseRupeesToPaise("1234.567").ok).toBe(false);
    expect(parseRupeesToPaise("-10").ok).toBe(false);
    expect(parseRupeesToPaise("0").ok).toBe(false);
    expect(parseRupeesToPaise("abc").ok).toBe(false);
  });
});

describe("ExpensesManager", () => {
  test("pages and searches beyond the first 100 vendors while preserving the selection", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ data: [], pagination: { page: 2, totalPages: 6 } }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: "101", name: "Zoya" }], pagination: { page: 1, totalPages: 1 } }));
    render(<VendorPicker label="Vendor" initial={[]} pages={6} value="old" onChange={() => {}}
      linked={{ id: "old", name: "Prior" }} />);
    fireEvent.click(screen.getByText("Find another vendor"));
    fireEvent.click(screen.getByText("Next vendors"));
    await screen.findByText(/Page 2 of 6/);
    fireEvent.change(screen.getByLabelText("Search vendors"), { target: { value: "Zoya" } });
    fireEvent.click(screen.getByRole("button", { name: "Search vendors" }));
    expect(await screen.findByText("Zoya")).toBeTruthy();
    expect(screen.getByText("Prior")).toBeTruthy();
    expect(fetchMock.mock.calls[1]?.[0]).toContain("search=Zoya");
  });
  test("rejects >2 decimal places inline and saves exact integer paise", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: SAMPLE_EXPENSE }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [SAMPLE_EXPENSE],
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <ExpensesManager
        initialExpenses={[]}
        initialPagination={{ page: 1, limit: 20, total: 0, totalPages: 1 }}
        activeEvents={[{ id: "ev-1", name: "Sangeet" }]}
        activeVendors={[{ id: "v-1", name: "Pixel Photography" }]}
        timeZone="America/New_York"
      />,
    );

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-02T02:30:00Z"));
    fireEvent.click(screen.getByRole("button", { name: "Add Expense" }));
    expect((screen.getByLabelText(/Expense date/) as HTMLInputElement).value).toBe("2026-09-01");
    vi.useRealTimers();
    fireEvent.change(screen.getByLabelText(/Expense title/), {
      target: { value: "Photographer advance" },
    });
    fireEvent.change(screen.getByLabelText(/Category/, { selector: 'select[name="category"]' }), {
      target: { value: "PHOTOGRAPHY" },
    });
    fireEvent.change(screen.getByLabelText(/Amount in INR/), {
      target: { value: "50000.755" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Expense" }));

    expect(
      await screen.findByText("Enter a valid amount in rupees (up to 2 decimal places)"),
    ).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Amount in INR/), {
      target: { value: "50000.75" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Expense" }));

    await waitFor(() => {
      expect(screen.getByText('Added "Photographer advance".')).toBeTruthy();
      expect(screen.getByText("₹50,000.75")).toBeTruthy();
      expect(screen.getByText("Pixel Photography (archived)")).toBeTruthy();
    });

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toMatchObject({
      title: "Photographer advance",
      amountPaise: 5_000_075,
      currency: "INR",
      category: "PHOTOGRAPHY",
    });
  });

  test("renders Indian-grouped total and category breakdown summary", () => {
    render(
      <ExpensesManager
        initialExpenses={[SAMPLE_EXPENSE]}
        initialPagination={{ page: 1, limit: 20, total: 1, totalPages: 1 }}
        initialSummary={{
          totalExpensePaise: 174_250_000,
          currency: "INR",
          byCategory: [
            { category: "VENUE", amountPaise: 100_000_000 },
            { category: "CATERING", amountPaise: 74_250_000 },
          ],
        }}
        activeEvents={[]}
        activeVendors={[]}
        timeZone="America/New_York"
      />,
    );

    expect(screen.getByText("₹17,42,500")).toBeTruthy();
    expect(screen.getByText("₹10,00,000")).toBeTruthy();
    expect(screen.getByText("(57%)")).toBeTruthy();
    expect(screen.getByText("₹7,42,500")).toBeTruthy();
    expect(screen.getByText("(43%)")).toBeTruthy();
  });
});
