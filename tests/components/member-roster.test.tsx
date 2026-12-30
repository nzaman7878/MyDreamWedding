import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MemberRosterPanel } from "../../src/components/members/member-roster-panel";
import type { WeddingMemberRosterItem } from "../../src/modules/members/service";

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

const MEMBERS: WeddingMemberRosterItem[] = [
  {
    membershipId: "m-admin",
    user: { id: "u1", name: "Meera Kapoor", email: "meera@example.com" },
    role: "ADMIN",
    joinedAt: "2026-12-20T10:00:00.000Z",
  },
  {
    membershipId: "m-mgr",
    user: { id: "u2", name: "Rohan Kapoor", email: "rohan@example.com" },
    role: "MANAGER",
    joinedAt: "2026-12-21T10:00:00.000Z",
  },
];

describe("MemberRosterPanel", () => {
  test("renders read-only roster for Manager", () => {
    render(
      <MemberRosterPanel
        initialMembers={MEMBERS}
        currentMembershipId="m-mgr"
        currentRole="MANAGER"
        timeZone="Asia/Kolkata"
      />,
    );

    expect(screen.getByText("Meera Kapoor")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
  });

  test("allows Admin to change roles and remove members, surfacing LAST_ADMIN errors", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { ...MEMBERS[1], role: "ADMIN" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: "LAST_ADMIN", message: "A wedding must have at least one Admin." },
          }),
          { status: 409, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    render(
      <MemberRosterPanel
        initialMembers={MEMBERS}
        currentMembershipId="m-admin"
        currentRole="ADMIN"
        timeZone="Asia/Kolkata"
      />,
    );

    fireEvent.change(screen.getByLabelText("Role for Rohan Kapoor"), {
      target: { value: "ADMIN" },
    });
    await waitFor(() => {
      expect(screen.getByText("Updated Rohan Kapoor's role to Admin.")).toBeTruthy();
    });

    const removeButtons = screen.getAllByRole("button", { name: /^Remove / });
    expect(removeButtons[0]?.getAttribute("aria-label")).toBe("Remove Meera Kapoor");
    fireEvent.click(removeButtons[0]!);
    expect(await screen.findByText("A wedding must have at least one Admin.")).toBeTruthy();

    fireEvent.click(removeButtons[1]!);
    await waitFor(() => {
      expect(screen.getByText("Removed Rohan Kapoor from this wedding workspace.")).toBeTruthy();
      expect(screen.queryByText("Rohan Kapoor")).toBeNull();
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
