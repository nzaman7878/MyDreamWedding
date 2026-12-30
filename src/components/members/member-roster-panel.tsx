"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Badge,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui";
import { formatWeddingDate } from "@/lib/format";
import type { WeddingMemberRosterItem } from "@/modules/members/service";

interface ErrorPayload {
  error?: {
    message?: string;
  };
}

interface MemberResponsePayload {
  data: WeddingMemberRosterItem;
}

export interface MemberRosterPanelProps {
  initialMembers: WeddingMemberRosterItem[];
  currentMembershipId: string;
  currentRole: "ADMIN" | "MANAGER";
  timeZone: string;
}

export function MemberRosterPanel({
  initialMembers,
  currentMembershipId,
  currentRole,
  timeZone,
}: MemberRosterPanelProps) {
  const router = useRouter();
  const [members, setMembers] = useState<WeddingMemberRosterItem[]>(initialMembers);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isAdmin = currentRole === "ADMIN";

  async function handleRoleChange(member: WeddingMemberRosterItem, nextRole: "ADMIN" | "MANAGER") {
    if (nextRole === member.role) return;
    setBusyId(member.membershipId);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const response = await fetch(`/api/members/${member.membershipId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setErrorMessage(payload?.error?.message ?? "Unable to update member role.");
        return;
      }

      const payload = (await response.json()) as MemberResponsePayload;
      setMembers((prev) =>
        prev.map((item) => (item.membershipId === member.membershipId ? payload.data : item)),
      );
      setStatusMessage(
        `Updated ${member.user.name}'s role to ${nextRole === "ADMIN" ? "Admin" : "Manager"}.`,
      );

      if (member.membershipId === currentMembershipId) {
        router.refresh();
      }
    } catch {
      setErrorMessage("Unable to reach the server. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(member: WeddingMemberRosterItem) {
    setBusyId(member.membershipId);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const response = await fetch(`/api/members/${member.membershipId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setErrorMessage(payload?.error?.message ?? "Unable to remove wedding member.");
        return;
      }

      if (member.membershipId === currentMembershipId) {
        router.push("/onboarding/create-wedding");
        router.refresh();
        return;
      }

      setMembers((prev) => prev.filter((item) => item.membershipId !== member.membershipId));
      setStatusMessage(`Removed ${member.user.name} from this wedding workspace.`);
    } catch {
      setErrorMessage("Unable to reach the server. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="flex flex-col gap-base">
      <div className="border-b border-outline pb-lg">
        <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
          Settings
        </p>
        <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
          Wedding Members
        </h1>
        <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
          {isAdmin
            ? "Manage family organisers and roles. Every wedding must keep at least one Admin."
            : "Family organisers collaborating on this wedding workspace. Only Admins can change roles or invite members."}
        </p>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-sm leading-[22px] text-on-error-subtle"
        >
          {errorMessage}
        </div>
      ) : null}

      {statusMessage ? (
        <div
          role="status"
          className="rounded-sm border border-success/30 bg-success-subtle px-md py-sm text-sm leading-[22px] text-on-success-subtle"
        >
          {statusMessage}
        </div>
      ) : null}

      <Table className="records members" aria-label="Wedding members">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Member</TableHeaderCell>
            <TableHeaderCell>Email</TableHeaderCell>
            <TableHeaderCell>Role</TableHeaderCell>
            <TableHeaderCell>Joined</TableHeaderCell>
            {isAdmin ? <TableHeaderCell align="right">Actions</TableHeaderCell> : null}
          </TableRow>
        </TableHead>
        <TableBody>
          {members.map((member) => {
            const isSelf = member.membershipId === currentMembershipId;
            return (
              <TableRow key={member.membershipId}>
                <TableCell className="font-medium">
                  {member.user.name}
                  {isSelf ? (
                    <span className="ml-sm text-xs font-normal text-on-surface-secondary">
                      (You)
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="text-on-surface-secondary">{member.user.email}</TableCell>
                <TableCell>
                  {isAdmin ? (
                    <select
                      id={`member-role-${member.membershipId}`}
                      name={`member-role-${member.membershipId}`}
                      aria-label={`Role for ${member.user.name}`}
                      value={member.role}
                      disabled={busyId === member.membershipId}
                      onChange={(event) =>
                        handleRoleChange(member, event.target.value as "ADMIN" | "MANAGER")
                      }
                      className="min-h-[44px] rounded-sm border border-outline-strong bg-surface-elevated px-sm py-xs text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
                    >
                      <option value="ADMIN">Admin</option>
                      <option value="MANAGER">Manager</option>
                    </select>
                  ) : (
                    <Badge variant={member.role === "ADMIN" ? "primary" : "neutral"}>
                      {member.role === "ADMIN" ? "Admin" : "Manager"}
                    </Badge>
                  )}
                </TableCell>
                <TableCell numeric><span className="xl:hidden">Joined </span>{formatWeddingDate(member.joinedAt, timeZone)}</TableCell>
                {isAdmin ? (
                  <TableCell align="right">
                    <Button
                      variant="outline"
                      size="sm"
                      isLoading={busyId === member.membershipId}
                      aria-label={`Remove ${member.user.name}`}
                      onClick={() => handleRemove(member)}
                    >
                      Remove
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}
