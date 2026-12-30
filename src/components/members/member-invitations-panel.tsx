"use client";

import { useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  EmptyState,
  InputField,
  SelectField,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui";
import { formatWeddingDate } from "@/lib/format";
import type { MemberInvitationSummary } from "@/modules/members/service";

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

interface InviteResponsePayload {
  data: MemberInvitationSummary;
}

const ROLE_OPTIONS = [
  { value: "MANAGER", label: "Manager" },
  { value: "ADMIN", label: "Admin" },
] as const;

export interface MemberInvitationsPanelProps {
  initialInvitations: MemberInvitationSummary[];
  timeZone: string;
  embedded?: boolean;
}

export function MemberInvitationsPanel({
  initialInvitations,
  timeZone,
  embedded = false,
}: MemberInvitationsPanelProps) {
  const [invitations, setInvitations] = useState<MemberInvitationSummary[]>(initialInvitations);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ADMIN" | "MANAGER">("MANAGER");
  const [submitting, setSubmitting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setStatusMessage(null);
    setFormError(null);
    setFieldErrors({});

    try {
      const response = await fetch("/api/members/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(payload?.error?.message ?? "Unable to send invitation. Please try again.");
        return;
      }

      const payload = (await response.json()) as InviteResponsePayload;
      setInvitations((prev) => [payload.data, ...prev]);
      setEmail("");
      setRole("MANAGER");
      setStatusMessage(`Invitation sent to ${payload.data.email}.`);
    } catch {
      setFormError("Unable to reach the server. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke(invitationId: string, inviteEmail: string) {
    setRevokingId(invitationId);
    setStatusMessage(null);
    setFormError(null);

    try {
      const response = await fetch(`/api/members/invitations/${invitationId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to revoke invitation.");
        return;
      }

      setInvitations((prev) => prev.filter((item) => item.id !== invitationId));
      setStatusMessage(`Revoked invitation for ${inviteEmail}.`);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-xl">
      {embedded ? null : (
        <div className="border-b border-outline pb-lg">
          <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
            Settings
          </p>
          <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
            Member Invitations
          </h1>
          <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
            Invite parents, siblings, and trusted family organisers to collaborate on your wedding.
          </p>
        </div>
      )}

      <form
        onSubmit={handleInvite}
        noValidate
        className="flex flex-col gap-lg rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl"
      >
        <h2 className="text-base font-semibold leading-6 text-on-surface">Invite a Family Member</h2>

        {formError ? (
          <div
            role="alert"
            className="rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-sm leading-[22px] text-on-error-subtle"
          >
            {formError}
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

        <div className="grid grid-cols-1 gap-base md:grid-cols-12 md:items-start">
          <InputField
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="rohan@example.com"
            required
            wrapperClassName="md:col-span-6"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldErrors.email}
          />
          <SelectField
            label="Role"
            name="role"
            options={ROLE_OPTIONS}
            hint={role === "ADMIN"
              ? "Admins can plan the wedding and manage family access."
              : "Managers can plan the wedding. Only admins can manage family access."}
            wrapperClassName="md:col-span-6"
            value={role}
            onChange={(event) => setRole(event.target.value as "ADMIN" | "MANAGER")}
            error={fieldErrors.role}
          />
        </div>

        <div className="flex justify-end border-t border-outline pt-base">
          <Button type="submit" isLoading={submitting}>
            {submitting ? "Sending Invitation..." : "Send Invitation"}
          </Button>
        </div>
      </form>

      <section className="flex flex-col gap-base">
        <h2 className="text-base font-semibold leading-6 text-on-surface">Pending Invitations</h2>
        {invitations.length === 0 ? (
          <EmptyState
            title="No pending invitations"
            description="Invited family organisers will appear here until they accept or you revoke the link."
          />
        ) : (
          <Table className="records invitations" aria-label="Member invitations">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Email</TableHeaderCell>
                <TableHeaderCell>Role</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Expires</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {invitations.map((invite) => (
                <TableRow key={invite.id}>
                  <TableCell className="font-medium">{invite.email}</TableCell>
                  <TableCell>
                    <Badge variant={invite.role === "ADMIN" ? "primary" : "neutral"}>
                      {invite.role === "ADMIN" ? "Admin" : "Manager"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={invite.isExpired ? "error" : "warning"} dot>
                      {invite.isExpired ? "Expired" : "Pending"}
                    </Badge>
                  </TableCell>
                  <TableCell numeric>
                    <span className="xl:hidden">Expires </span>
                    {formatWeddingDate(invite.expiresAt, timeZone)}
                  </TableCell>
                  <TableCell align="right">
                    <Button
                      variant="outline"
                      size="sm"
                      isLoading={revokingId === invite.id}
                      aria-label={`Revoke invitation for ${invite.email}`}
                      onClick={() => handleRevoke(invite.id, invite.email)}
                    >
                      Revoke
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
