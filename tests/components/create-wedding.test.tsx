import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CreateWeddingForm } from "../../src/components/wedding/create-wedding-form";

const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

beforeEach(() => {
  pushMock.mockReset();
  refreshMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CreateWeddingForm", () => {
  test("displays field validation errors and redirects to /app after creating a wedding", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid request data",
              details: { "location.city": "Wedding city is required", title: "Shorten the title" },
            },
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "wed-1" } }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      );

    render(<CreateWeddingForm />);
    const extras = screen.getByLabelText(/Wedding title/).closest("details");
    expect(extras?.open).toBe(false);
    fireEvent.change(screen.getByLabelText(/Bride's name/), { target: { value: "Meera" } });
    fireEvent.change(screen.getByLabelText(/Groom's name/), { target: { value: "Aarav" } });
    fireEvent.change(screen.getByLabelText(/Primary wedding date/), {
      target: { value: "2027-02-14" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Wedding Workspace" }));

    expect(await screen.findByText("Wedding city is required")).toBeTruthy();
    expect(extras?.open).toBe(true);
    expect(pushMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Wedding city/), { target: { value: "Udaipur" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Wedding Workspace" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/app");
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("redirects to /app when account already has a wedding", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "ALREADY_HAS_WEDDING", message: "You already belong to a wedding." },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<CreateWeddingForm />);
    fireEvent.change(screen.getByLabelText(/Bride's name/), { target: { value: "Meera" } });
    fireEvent.change(screen.getByLabelText(/Groom's name/), { target: { value: "Aarav" } });
    fireEvent.change(screen.getByLabelText(/Primary wedding date/), {
      target: { value: "2027-02-14" },
    });
    fireEvent.change(screen.getByLabelText(/Wedding city/), { target: { value: "Udaipur" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Wedding Workspace" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/app");
    });
  });

  test("validates empty wedding date inline without sending a request", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");

    render(<CreateWeddingForm />);
    fireEvent.click(screen.getByRole("button", { name: "Create Wedding Workspace" }));

    expect(await screen.findByText("Enter a valid wedding date (YYYY-MM-DD)")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
