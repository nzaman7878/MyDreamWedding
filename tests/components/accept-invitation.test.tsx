import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AcceptInvitationPanel } from "../../src/components/members/accept-invitation-panel";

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

describe("AcceptInvitationPanel", () => {
  test("preserves invite link across sign in and sign up when signed out", () => {
    render(
      <AcceptInvitationPanel
        token="tok123"
        invitedEmail="rohan@example.com"
        requiresLogin={true}
        currentUserEmail={null}
        hasExistingWedding={false}
      />,
    );

    expect(
      screen.getByRole("link", { name: "Sign In to Accept Invitation" }).getAttribute("href"),
    ).toBe("/login?next=%2Fmember-invite%3Ftoken%3Dtok123");
    expect(
      screen.getByRole("link", { name: "Create a New Account" }).getAttribute("href"),
    ).toBe("/signup?next=%2Fmember-invite%3Ftoken%3Dtok123");
  });

  test("warns on wrong email and signs out to switch account", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), { status: 200 }),
    );

    render(
      <AcceptInvitationPanel
        token="tok123"
        invitedEmail="rohan@example.com"
        requiresLogin={true}
        currentUserEmail="other@example.com"
        hasExistingWedding={false}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain("other@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Sign Out & Switch Account" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/login?next=%2Fmember-invite%3Ftoken%3Dtok123");
    });
  });

  test("accepts invitation when signed-in email matches and user has no wedding", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { weddingId: "w1", role: "MANAGER" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <AcceptInvitationPanel
        token="tok123"
        invitedEmail="Rohan@example.com"
        requiresLogin={true}
        currentUserEmail="rohan@example.com"
        hasExistingWedding={false}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Accept Invitation" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/member-invitations/tok123/accept", {
        method: "POST",
      });
      expect(pushMock).toHaveBeenCalledWith("/app");
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });
});
