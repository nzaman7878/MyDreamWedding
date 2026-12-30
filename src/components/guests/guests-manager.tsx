"use client";

import { ListPagination } from "@/components/ui/list-pagination";

import { CampaignHistory } from "./campaign-history";
import { useEffect, useRef, useState, type FormEvent } from "react";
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
  TextAreaField,
} from "@/components/ui";
import type { PagePagination } from "@/server/http/response";
import { useCampaigns } from "./use-campaigns";
import type { RsvpStatus } from "@/modules/guests/models";
import type { GuestSummary, RsvpSummary } from "@/modules/guests/service";

export interface GuestEventOption {
  id: string;
  name: string;
}

const RSVP_OPTIONS: ReadonlyArray<{ value: RsvpStatus; label: string }> = [
  { value: "PENDING", label: "Pending" },
  { value: "ATTENDING", label: "Attending" },
  { value: "NOT_ATTENDING", label: "Not Attending" },
];

const RSVP_BADGE: Record<RsvpStatus, { label: string; variant: "warning" | "success" | "error" }> = {
  PENDING: { label: "Pending", variant: "warning" },
  ATTENDING: { label: "Attending", variant: "success" },
  NOT_ATTENDING: { label: "Not Attending", variant: "error" },
};

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

interface FilterState {
  search: string;
  rsvpStatus: RsvpStatus | "";
  eventId: string;
}

const EMPTY_FILTERS: FilterState = {
  search: "",
  rsvpStatus: "",
  eventId: "",
};

interface GuestFormState {
  name: string;
  email: string;
  phone: string;
  maxGuests: string;
  invitedEventIds: string[];
  notes: string;
}

const EMPTY_FORM: GuestFormState = {
  name: "",
  email: "",
  phone: "",
  maxGuests: "1",
  invitedEventIds: [],
  notes: "",
};

function buildGuestsQueryString(filters: FilterState, page: number, limit: number) {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.rsvpStatus) params.set("rsvpStatus", filters.rsvpStatus);
  if (filters.eventId) params.set("eventId", filters.eventId);
  return params.toString();
}

interface GuestShareState {
  guestId: string;
  guestName: string;
  url: string;
  whatsappUrl: string;
}

export interface GuestsManagerProps {
  initialPending?: boolean;
  initialGuests: GuestSummary[];
  initialPagination: PagePagination;
  initialRsvpSummary?: RsvpSummary;
  activeEvents: GuestEventOption[];
}

export function GuestsManager({
  initialPending = false,
  initialGuests,
  initialPagination,
  initialRsvpSummary,
  activeEvents,
}: GuestsManagerProps) {
  const [guests, setGuests] = useState<GuestSummary[]>(initialGuests);
  const [pagination, setPagination] = useState<PagePagination>(initialPagination);
  const [rsvpSummary, setRsvpSummary] = useState<RsvpSummary | null>(initialRsvpSummary ?? null);
  const [filters, setFilters] = useState<FilterState>(initialPending ? { ...EMPTY_FILTERS, rsvpStatus: "PENDING" } : EMPTY_FILTERS);
  const [searchDraft, setSearchDraft] = useState("");
  const [loadingList, setLoadingList] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingGuest, setEditingGuest] = useState<GuestSummary | null>(null);
  const [form, setForm] = useState<GuestFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [shareLoadingId, setShareLoadingId] = useState<string | null>(null);
  const shareTrigger = useRef<HTMLButtonElement>(null);
  const shareDialog = useRef<HTMLDialogElement>(null);
  const [shareState, setShareState] = useState<GuestShareState | null>(null);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [copyFallbackMessage, setCopyFallbackMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function refreshRsvpSummary() {
    if (!initialRsvpSummary) return;
    try {
      const response = await fetch("/api/guests/rsvp-summary");
      if (!response.ok) return;
      const payload = (await response.json()) as { data: RsvpSummary };
      setRsvpSummary(payload.data);
    } catch {
      // Non-blocking summary refresh
    }
  }

  async function fetchGuests(nextFilters = filters, nextPage = 1) {
    setLoadingList(true);
    setFormError(null);
    try {
      const qs = buildGuestsQueryString(nextFilters, nextPage, pagination.limit);
      const response = await fetch(`/api/guests?${qs}`);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to load guests.");
        return;
      }
      const payload = (await response.json()) as {
        data: GuestSummary[];
        pagination: PagePagination;
      };
      setGuests(payload.data);
      setPagination(payload.pagination);
      setFilters(nextFilters);
      const url = new URL(window.location.href);
      if (url.searchParams.has("pending") && nextFilters.rsvpStatus !== "PENDING") {
        url.searchParams.delete("pending");
        window.history.replaceState(null, "", url);
      }
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setLoadingList(false);
    }
  }

  function hasActiveFilters(): boolean {
    return Boolean(filters.search.trim() || filters.rsvpStatus || filters.eventId);
  }

  function openCreate() {
    setEditingGuest(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormError(null);
    setStatusMessage(null);
    setFormOpen(true);
  }

  function openEdit(guest: GuestSummary) {
    setEditingGuest(guest);
    setFieldErrors({});
    setFormError(null);
    setStatusMessage(null);
    setForm({
      name: guest.name,
      email: guest.email ?? "",
      phone: guest.phone ?? "",
      maxGuests: String(guest.maxGuests),
      invitedEventIds: [...guest.invitedEventIds],
      notes: guest.notes ?? "",
    });
    setFormOpen(true);
  }

  function toggleEventSelection(eventId: string) {
    setForm((prev) => {
      const exists = prev.invitedEventIds.includes(eventId);
      return {
        ...prev,
        invitedEventIds: exists
          ? prev.invitedEventIds.filter((id) => id !== eventId)
          : [...prev.invitedEventIds, eventId],
      };
    });
  }

  const archivedOptionsForEdit = editingGuest
    ? editingGuest.invitedEvents.filter(
        (event) =>
          event.archivedAt !== null && !activeEvents.some((active) => active.id === event.id),
      )
    : [];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setStatusMessage(null);

    if (!form.name.trim()) {
      setFieldErrors({ name: "Guest name is required" });
      return;
    }

    const maxGuestsNum = Number(form.maxGuests);
    if (!Number.isInteger(maxGuestsNum) || maxGuestsNum < 1 || maxGuestsNum > 10000) {
      setFieldErrors({ maxGuests: "Enter a whole number between 1 and 10,000" });
      return;
    }

    const body = {
      name: form.name.trim(),
      email: form.email,
      phone: form.phone,
      maxGuests: maxGuestsNum,
      invitedEventIds: form.invitedEventIds,
      notes: form.notes,
      ...(editingGuest ? { expectedVersion: editingGuest.version } : {}),
    };

    setSubmitting(true);
    try {
      const response = await fetch(editingGuest ? `/api/guests/${editingGuest.id}` : "/api/guests", {
        method: editingGuest ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(payload?.error?.message ?? "Unable to save guest.");
        return;
      }

      const payload = (await response.json()) as { data: GuestSummary };
      setFormOpen(false);
      setEditingGuest(null);
      setStatusMessage(
        editingGuest ? `Updated "${payload.data.name}".` : `Added "${payload.data.name}".`,
      );
      await Promise.all([
        fetchGuests(filters, editingGuest ? pagination.page : 1),
        refreshRsvpSummary(),
      ]);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    const dialog = shareDialog.current;
    if (!dialog || !shareState) return;
    dialog.showModal();
    dialog.querySelector("input")?.focus();
    return () => {
      dialog.close();
      shareTrigger.current?.focus();
    };
  }, [shareState]);

  async function handleOpenShare(guest: GuestSummary) {
    setShareLoadingId(guest.id);
    setShareState(null);
    setCopiedShareLink(false);
    setCopyFallbackMessage(null);
    setFormError(null);
    setStatusMessage(null);
    try {
      const response = await fetch(`/api/guests/${guest.id}/invitation-link`);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to load invitation link.");
        return;
      }
      const payload = (await response.json()) as {
        data: { url: string; whatsappUrl: string };
      };
      setShareState({
        guestId: guest.id,
        guestName: guest.name,
        url: payload.data.url,
        whatsappUrl: payload.data.whatsappUrl,
      });
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setShareLoadingId(null);
    }
  }

  async function handleCopyShareLink() {
    if (!shareState) return;
    setCopyFallbackMessage(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(shareState.url);
      setCopiedShareLink(true);
    } catch {
      setCopiedShareLink(false);
      setCopyFallbackMessage("Copy is unavailable here. Select the link above to copy it manually.");
    }
  }

  const {
    campaignBusyKey, activeBatch, setActiveBatch, batchRefreshing, batchRetrying,
    refreshBatchProgress, enqueueEmailCampaign, handleRetryFailedBatch,
  } = useCampaigns(setFormError, setStatusMessage);

  async function handleDelete(guest: GuestSummary) {
    setBusyId(guest.id);
    setFormError(null);
    setStatusMessage(null);
    try {
      const response = await fetch(`/api/guests/${guest.id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to delete guest.");
        return;
      }
      setConfirmDeleteId(null);
      if (shareState?.guestId === guest.id) {
        setShareState(null);
      }
      setGuests((prev) => prev.filter((item) => item.id !== guest.id));
      setPagination((prev) => ({ ...prev, total: Math.max(0, prev.total - 1) }));
      setStatusMessage(`Deleted "${guest.name}".`);
      void refreshRsvpSummary();
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void fetchGuests({ ...filters, search: searchDraft }, 1);
  }

  return (
    <div className="flex flex-col gap-base md:gap-lg">
      <header className="flex flex-wrap items-center justify-between gap-sm">
        <h1 className="font-editorial text-4xl font-semibold">Guest List</h1>
        <Button onClick={openCreate}>Add Guest</Button>
      </header>

      <details className="group border-y border-outline py-xs">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-sm text-sm font-semibold text-primary">
          Invitations &amp; reminders
          <span aria-hidden="true" className="text-xl group-open:rotate-45">+</span>
        </summary>
        <div className="flex flex-wrap items-start gap-sm pb-md">
          <Button
            variant="outline"
            isLoading={campaignBusyKey === "bulk-invitations"}
            onClick={() =>
              void enqueueEmailCampaign({
                busyKey: "bulk-invitations",
                label: "Invitation Campaign",
                url: "/api/guests/actions/send-invitations",
                body: { scope: "ALL_UNSENT" },
              })
            }
          >
            Send Invitations
          </Button>
          <Button
            variant="outline"
            isLoading={campaignBusyKey === "bulk-reminders"}
            onClick={() =>
              void enqueueEmailCampaign({
                busyKey: "bulk-reminders",
                label: "RSVP Reminder Campaign",
                url: "/api/guests/actions/send-reminders",
                body: { scope: "ALL_PENDING_RSVP" },
              })
            }
          >
            Send Reminders
          </Button>
          <CampaignHistory onSelect={(batchId, label) => {
            setActiveBatch({ batchId, label, progress: null, skippedMissingEmail: 0,
              skippedIneligible: 0, skippedDuplicate: 0 });
            void refreshBatchProgress(batchId);
          }} />

        </div>
      </details>

      {activeBatch ? (
        <section
          aria-label="Email campaign progress"
          className="flex flex-col gap-base rounded-md border border-outline bg-surface-elevated p-base sm:p-lg"
        >
          <div className="flex flex-wrap items-start justify-between gap-base">
            <div>
              <h2 className="text-base font-semibold leading-6 text-on-surface">
                {activeBatch.label}
              </h2>
              <p className="mt-0.5 text-[13px] tabular-nums text-on-surface-secondary">
                {activeBatch.progress
                  ? activeBatch.progress.completed
                    ? "Batch finished processing."
                    : "Scheduled for background delivery."
                  : "Checking delivery progress..."}
                {activeBatch.skippedMissingEmail > 0
                  ? ` · ${activeBatch.skippedMissingEmail} skipped (no email)`
                  : ""}
                {activeBatch.skippedIneligible > 0
                  ? ` · ${activeBatch.skippedIneligible} skipped (ineligible)`
                  : ""}
                {activeBatch.skippedDuplicate > 0
                  ? ` · ${activeBatch.skippedDuplicate} already queued`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-xs">
              <Button
                variant="outline"
                size="sm"
                isLoading={batchRefreshing}
                onClick={() => void refreshBatchProgress(activeBatch.batchId)}
              >
                Refresh Status
              </Button>
              {activeBatch.progress && activeBatch.progress.failed > 0 ? (
                <Button
                  size="sm"
                  isLoading={batchRetrying}
                  onClick={() => void handleRetryFailedBatch()}
                >
                  Retry Failed ({activeBatch.progress.failed})
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" onClick={() => setActiveBatch(null)}>
                Dismiss
              </Button>
            </div>
          </div>

          {activeBatch.progress ? (
            <dl className="grid grid-cols-2 gap-sm text-sm sm:grid-cols-5">
              <div className="rounded-sm border border-outline bg-surface px-md py-sm">
                <dt className="text-xs text-on-surface-secondary">Sent</dt>
                <dd className="font-semibold tabular-nums text-success">
                  {activeBatch.progress.sent}
                </dd>
              </div>
              <div className="rounded-sm border border-outline bg-surface px-md py-sm">
                <dt className="text-xs text-on-surface-secondary">Pending</dt>
                <dd className="font-semibold tabular-nums text-on-surface">
                  {activeBatch.progress.pending}
                </dd>
              </div>
              <div className="rounded-sm border border-outline bg-surface px-md py-sm">
                <dt className="text-xs text-on-surface-secondary">Processing</dt>
                <dd className="font-semibold tabular-nums text-info">
                  {activeBatch.progress.processing}
                </dd>
              </div>
              <div className="rounded-sm border border-outline bg-surface px-md py-sm">
                <dt className="text-xs text-on-surface-secondary">Failed</dt>
                <dd className="font-semibold tabular-nums text-error">
                  {activeBatch.progress.failed}
                </dd>
              </div>
              <div className="rounded-sm border border-outline bg-surface px-md py-sm">
                <dt className="text-xs text-on-surface-secondary">Cancelled</dt>
                <dd className="font-semibold tabular-nums text-on-surface-secondary">
                  {activeBatch.progress.cancelled}
                </dd>
              </div>
            </dl>
          ) : null}
        </section>
      ) : null}

      {rsvpSummary ? (
        <section
          aria-label="RSVP summary"
          className="flex flex-wrap items-baseline gap-x-lg gap-y-xs text-sm tabular-nums text-on-surface-secondary"
        >
          <strong className="text-base text-on-surface">{rsvpSummary.totalGuests} households</strong>
          <span className="text-success">{rsvpSummary.attendingInvitations} attending ({rsvpSummary.totalPeopleAttending} people)</span>
          <span>{rsvpSummary.pendingInvitations} pending</span>
          <span>{rsvpSummary.notAttendingInvitations} declined</span>
        </section>
      ) : null}

      {/* Search & filters */}
      <div className={`grid gap-sm md:grid-cols-12 md:items-start ${formOpen ? "" : "guest-filters"}`}>
        <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-end gap-sm md:col-span-8">
          <InputField
            label="Search guests"
            type="search"
            placeholder="Name, email, or phone"
            wrapperClassName="min-w-[180px] flex-1"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
          <Button type="submit" variant="outline" isLoading={loadingList} className="shrink-0">
            Search
          </Button>
        </form>

        <details className="md:col-span-4 md:pt-5">
          <summary className="min-h-11 cursor-pointer rounded-sm border border-outline-strong bg-surface-elevated px-base py-md text-sm font-medium">
            Filters {filters.rsvpStatus === "PENDING" ? "· Pending" : filters.rsvpStatus || filters.eventId ? "· applied" : ""}
          </summary>
          <div className="grid gap-md py-md">
            <SelectField
              label="RSVP status"
              placeholder="All statuses"
              options={RSVP_OPTIONS}
              value={filters.rsvpStatus}
              onChange={(event) =>
                void fetchGuests({ ...filters, rsvpStatus: event.target.value as RsvpStatus | "" }, 1)
              }
            />

            <SelectField
              label="Invited event"
              placeholder="All events"
              options={activeEvents.map((event) => ({ value: event.id, label: event.name }))}
              value={filters.eventId}
              onChange={(event) => void fetchGuests({ ...filters, eventId: event.target.value }, 1)}
            />
          </div>
        </details>
      </div>

      {hasActiveFilters() ? (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearchDraft("");
              void fetchGuests(EMPTY_FILTERS, 1);
            }}
          >
            Clear Filters
          </Button>
        </div>
      ) : null}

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

      {shareState ? (
        <dialog
          ref={shareDialog}
          onCancel={() => setShareState(null)}
          aria-label={`Share invitation for ${shareState.guestName}`}
          className="share-sheet"
        >
          <div className="flex flex-wrap items-start justify-between gap-base">
            <div>
              <h2 className="text-base font-semibold leading-6 text-on-surface">
                Share invitation for {shareState.guestName}
              </h2>
              <p className="mt-0.5 text-[13px] leading-5 text-on-surface-secondary">
                This private link stays the same for this household and requires no login.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                shareDialog.current?.close();
                setShareState(null);
                setCopiedShareLink(false);
                setCopyFallbackMessage(null);
              }}
            >
              Close
            </Button>
          </div>

          <InputField
            label="Private invitation link"
            name="invitationLink"
            type="text"
            readOnly
            value={shareState.url}
            onFocus={(event) => event.currentTarget.select()}
          />

          {copyFallbackMessage ? (
            <p role="alert" className="text-[13px] leading-5 text-on-warning-subtle">
              {copyFallbackMessage}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-sm">
            <Button onClick={() => void handleCopyShareLink()}>
              {copiedShareLink ? "Link Copied" : "Copy Link"}
            </Button>
            <a
              href={shareState.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center rounded-sm border border-outline-strong bg-surface-elevated px-lg py-md text-sm font-medium text-on-surface transition-colors duration-[120ms] ease-out hover:border-primary hover:text-primary"
            >
              Share on WhatsApp
            </a>
            <a
              href={shareState.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center rounded-sm px-md py-sm text-sm font-medium text-primary hover:underline"
            >
              Open Invitation
            </a>
          </div>
        </dialog>
      ) : null}

      {formOpen ? (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-lg rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl"
        >
          <div className="flex items-center justify-between gap-base">
            <h2 className="text-base font-semibold leading-6 text-on-surface">
              {editingGuest ? `Edit ${editingGuest.name}` : "Add Guest Household"}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFormOpen(false);
                setEditingGuest(null);
                setFieldErrors({});
              }}
            >
              Cancel
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              autoFocus
              label="Guest / household name"
              name="name"
              placeholder="Vikram Patel"
              required
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              error={fieldErrors.name}
            />
            <InputField
              label="Maximum guests allowed"
              name="maxGuests"
              type="number"
              min={1}
              max={10000}
              required
              hint="Total party size including the named guest."
              value={form.maxGuests}
              onChange={(event) => setForm((prev) => ({ ...prev, maxGuests: event.target.value }))}
              error={fieldErrors.maxGuests}
            />
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              label="Email address (optional)"
              name="email"
              type="email"
              placeholder="vikram@example.com"
              value={form.email}
              onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
              error={fieldErrors.email}
            />
            <InputField
              label="Phone number (optional)"
              name="phone"
              type="tel"
              placeholder="+91 98765 43210"
              value={form.phone}
              onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))}
              error={fieldErrors.phone}
            />
          </div>

          <fieldset className="flex flex-col gap-sm">
            <legend className="text-xs font-medium leading-4 tracking-[0.015em] text-on-surface">
              Invited events
            </legend>
            {activeEvents.length === 0 && archivedOptionsForEdit.length === 0 ? (
              <p className="text-[13px] text-on-surface-secondary">
                No active events yet. You can add this guest now and assign ceremonies later.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-sm sm:grid-cols-2 lg:grid-cols-3">
                {activeEvents.map((ev) => (
                  <label
                    key={ev.id}
                    className="flex min-h-[44px] cursor-pointer items-center gap-sm rounded-sm border border-outline px-md py-xs text-sm text-on-surface hover:border-primary"
                  >
                    <input
                      type="checkbox"
                      checked={form.invitedEventIds.includes(ev.id)}
                      onChange={() => toggleEventSelection(ev.id)}
                      className="h-4 w-4 rounded-sm border-outline-strong text-primary focus:ring-primary"
                    />
                    <span>{ev.name}</span>
                  </label>
                ))}
                {archivedOptionsForEdit.map((ev) => (
                  <label
                    key={ev.id}
                    className="flex min-h-[44px] cursor-pointer items-center gap-sm rounded-sm border border-outline bg-surface px-md py-xs text-sm text-on-surface-secondary"
                  >
                    <input
                      type="checkbox"
                      checked={form.invitedEventIds.includes(ev.id)}
                      onChange={() => toggleEventSelection(ev.id)}
                      className="h-4 w-4 rounded-sm border-outline-strong text-primary focus:ring-primary"
                    />
                    <span>{ev.name} (archived)</span>
                  </label>
                ))}
              </div>
            )}
            {fieldErrors.invitedEventIds ? (
              <p role="alert" className="text-[13px] text-error">
                {fieldErrors.invitedEventIds}
              </p>
            ) : null}
          </fieldset>

          <TextAreaField
            label="Notes (optional)"
            name="notes"
            rows={2}
            placeholder="Family friend, arrival notes, etc."
            value={form.notes}
            onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
            error={fieldErrors.notes}
          />

          <div className="flex justify-end border-t border-outline pt-base">
            <Button type="submit" isLoading={submitting}>
              {submitting ? "Saving Guest..." : editingGuest ? "Save Guest Changes" : "Save Guest"}
            </Button>
          </div>
        </form>
      ) : null}

      {guests.length === 0 ? (
        <EmptyState
          title={hasActiveFilters() ? "No matching guests" : "No guests added yet"}
          description={
            hasActiveFilters()
              ? "Try a different search query or clear filters to view the full guest list."
              : "Add one household per invitation. Choose their ceremonies and how many people can attend."
          }
          action={
            hasActiveFilters() ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearchDraft("");
                  void fetchGuests(EMPTY_FILTERS, 1);
                }}
              >
                Clear Filters
              </Button>
            ) : (
              <Button onClick={openCreate}>Add First Guest</Button>
            )
          }
        />
      ) : (
        <>
          <Table className="records households">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Guest</TableHeaderCell>
                <TableHeaderCell>Contact</TableHeaderCell>
                <TableHeaderCell align="right">Max Guests</TableHeaderCell>
                <TableHeaderCell>Events</TableHeaderCell>
                <TableHeaderCell>RSVP</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {guests.map((guest) => {
                const badge = RSVP_BADGE[guest.rsvpStatus];
                return (
                  <TableRow key={guest.id}>
                    <TableCell className="font-semibold">{guest.name}</TableCell>
                    <TableCell className="text-on-surface-secondary">
                      <p>{guest.email ?? "—"}</p>
                      {guest.phone ? (
                        <p className="text-[12px] tabular-nums">{guest.phone}</p>
                      ) : null}
                    </TableCell>
                    <TableCell align="right" numeric>
                      <span className="xl:hidden">Up to </span>{guest.maxGuests}<span className="xl:hidden"> guests</span>
                    </TableCell>
                    <TableCell className="text-on-surface-secondary">
                      {guest.invitedEvents.length > 0
                        ? guest.invitedEvents
                            .map((ev) => (ev.archivedAt ? `${ev.name} (archived)` : ev.name))
                            .join(", ")
                        : "None selected"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Badge variant={badge.variant} dot>
                        {badge.label}
                        {guest.rsvpStatus === "ATTENDING" && guest.attendingCount !== null
                          ? ` (${guest.attendingCount})`
                          : ""}
                      </Badge>
                    </TableCell>
                    <TableCell align="right">
                      {confirmDeleteId === guest.id ? (
                        <div className="flex flex-wrap justify-end gap-xs">
                          <span className="self-center text-[12px] text-on-surface-secondary">
                            Invalidates invite link.
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel <span className="sr-only">deletion of {guest.name}</span>
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            isLoading={busyId === guest.id}
                            onClick={() => void handleDelete(guest)}
                          >
                            Confirm Delete <span className="sr-only">for {guest.name}</span>
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap justify-end gap-xs">
                          {guest.email ? (
                            <Button
                              variant="outline"
                              size="sm"
                              isLoading={campaignBusyKey === `inv-${guest.id}`}
                              onClick={() =>
                                void enqueueEmailCampaign({
                                  busyKey: `inv-${guest.id}`,
                                  label: `Invitation for ${guest.name}`,
                                  url: `/api/guests/${guest.id}/send-invitation`,
                                })
                              }
                            >
                              Send Invite <span className="sr-only">to {guest.name}</span>
                            </Button>
                          ) : null}
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={shareLoadingId !== null}
                            isLoading={shareLoadingId === guest.id}
                            onClick={event => {
                              shareTrigger.current = event.currentTarget;
                              void handleOpenShare(guest);
                            }}
                          >
                            Share <span className="sr-only">invitation for {guest.name}</span>
                          </Button>
                          <details>
                            <summary className="min-h-11 cursor-pointer px-sm py-md font-medium text-primary">More <span className="sr-only">actions for {guest.name}</span></summary>
                            {guest.email && guest.rsvpStatus === "PENDING" ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                isLoading={campaignBusyKey === `rem-${guest.id}`}
                                onClick={() =>
                                  void enqueueEmailCampaign({
                                    busyKey: `rem-${guest.id}`,
                                    label: `Reminder for ${guest.name}`,
                                    url: `/api/guests/${guest.id}/send-reminder`,
                                  })
                                }
                              >
                                Remind <span className="sr-only">{guest.name}</span>
                              </Button>
                            ) : null}
                            <Button variant="outline" size="sm" onClick={() => openEdit(guest)}>
                              Edit <span className="sr-only">{guest.name}</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmDeleteId(guest.id)}
                            >
                              Delete <span className="sr-only">{guest.name}</span>
                            </Button>
                          </details>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <ListPagination
            pagination={pagination}
            label="guests"
            busy={loadingList}
            onPage={page => void fetchGuests(filters, page)}
          />
        </>
      )}
    </div>
  );
}
