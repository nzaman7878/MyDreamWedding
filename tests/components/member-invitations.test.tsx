import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { MemberInvitationsPanel } from "../../src/components/members/member-invitations-panel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("MemberInvitationsPanel", () => {
  test("sends an invitation, renders pending row, and revokes it", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: "inv-1",
              email: "rohan@example.com",
              role: "MANAGER",
              status: "PENDING",
              expiresAt: "2027-01-02T12:00:00.000Z",
              isExpired: false,
              createdAt: "2026-12-26T12:00:00.000Z",
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    render(<MemberInvitationsPanel initialInvitations={[]} timeZone="Asia/Kolkata" />);
    expect(screen.getByText("No pending invitations")).toBeTruthy();
    const roles = screen.getByRole("combobox", { name: "Role" });
    expect(screen.getByText(/Only admins can manage family access/)).toBeTruthy();
    fireEvent.change(roles, { target: { value: "ADMIN" } });
    expect(screen.getByText(/Admins can plan the wedding/)).toBeTruthy();
    fireEvent.change(roles, { target: { value: "MANAGER" } });

    fireEvent.change(screen.getByLabelText(/Email address/), {
      target: { value: "rohan@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Invitation" }));

    await waitFor(() => {
      expect(screen.getByText("Invitation sent to rohan@example.com.")).toBeTruthy();
      expect(screen.getByText("rohan@example.com")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Revoke invitation for rohan@example.com" }));

    await waitFor(() => {
      expect(screen.getByText("Revoked invitation for rohan@example.com.")).toBeTruthy();
      expect(screen.getByText("No pending invitations")).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("shows duplicate error alert when server returns 409", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "CONFLICT",
            message: "A pending invitation already exists for this email address.",
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<MemberInvitationsPanel initialInvitations={[]} timeZone="Asia/Kolkata" />);
    fireEvent.change(screen.getByLabelText(/Email address/), {
      target: { value: "rohan@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Invitation" }));

    expect(
      await screen.findByText("A pending invitation already exists for this email address."),
    ).toBeTruthy();
  });
});
