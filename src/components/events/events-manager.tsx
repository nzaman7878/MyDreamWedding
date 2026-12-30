"use client";

import { Pavilion } from "@/components/ui/pavilion";
import { useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  EmptyState,
  InputField,
  SelectField,
  TextAreaField,
} from "@/components/ui";
import { timeZoneLabel, formatWeddingDate, formatWeddingTime } from "@/lib/format";
import { isoToZonedDateAndTime, zonedDateTimeToIso } from "@/lib/timezone";
import type { EventType } from "@/modules/events/models";
import type { EventSummary } from "@/modules/events/service";

const EVENT_TYPE_OPTIONS: ReadonlyArray<{ value: EventType; label: string }> = [
  { value: "ROKA", label: "Roka" },
  { value: "ENGAGEMENT", label: "Engagement" },
  { value: "MEHENDI", label: "Mehendi" },
  { value: "HALDI", label: "Haldi" },
  { value: "SANGEET", label: "Sangeet" },
  { value: "COCKTAIL", label: "Cocktail" },
  { value: "WEDDING", label: "Wedding" },
  { value: "RECEPTION", label: "Reception" },
  { value: "CUSTOM", label: "Custom Event" },
];

const TYPE_LABELS = Object.fromEntries(
  EVENT_TYPE_OPTIONS.map((option) => [option.value, option.label]),
) as Record<EventType, string>;

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

interface EventFormState {
  name: string;
  type: EventType | "";
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  venueName: string;
  address: string;
  dressCode: string;
  description: string;
}

function createEmptyForm(defaultDate: string): EventFormState {
  return {
    name: "",
    type: "",
    startDate: defaultDate,
    startTime: "18:00",
    endDate: "",
    endTime: "",
    venueName: "",
    address: "",
    dressCode: "",
    description: "",
  };
}

function eventToForm(event: EventSummary, timeZone: string): EventFormState {
  const start = isoToZonedDateAndTime(event.startsAt, timeZone);
  const end = event.endsAt ? isoToZonedDateAndTime(event.endsAt, timeZone) : null;
  return {
    name: event.name,
    type: event.type ?? "",
    startDate: start.date,
    startTime: start.time,
    endDate: end?.date ?? "",
    endTime: end?.time ?? "",
    venueName: event.venueName ?? "",
    address: event.address ?? "",
    dressCode: event.dressCode ?? "",
    description: event.description ?? "",
  };
}

export interface EventsManagerProps {
  initialEvents: EventSummary[];
  defaultWeddingDate: string;
  timeZone: string;
}

export function EventsManager({
  initialEvents,
  defaultWeddingDate,
  timeZone,
}: EventsManagerProps) {
  const [events, setEvents] = useState<EventSummary[]>(initialEvents);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventSummary | null>(null);
  const [form, setForm] = useState<EventFormState>(() => createEmptyForm(defaultWeddingDate));
  const [submitting, setSubmitting] = useState(false);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function sortChronologically(items: EventSummary[]): EventSummary[] {
    return [...items].sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
    );
  }

  async function refreshList(nextIncludeArchived: boolean) {
    setLoadingList(true);
    setFormError(null);
    try {
      const response = await fetch(
        `/api/events?includeArchived=${nextIncludeArchived ? "true" : "false"}`,
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to load events.");
        return;
      }
      const payload = (await response.json()) as { data: EventSummary[] };
      setEvents(sortChronologically(payload.data));
      setIncludeArchived(nextIncludeArchived);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setLoadingList(false);
    }
  }

  function openCreate(presetType?: EventType) {
    setEditingEvent(null);
    setFieldErrors({});
    setFormError(null);
    setStatusMessage(null);
    const base = createEmptyForm(defaultWeddingDate);
    if (presetType) {
      base.type = presetType;
      base.name = presetType === "CUSTOM" ? "" : TYPE_LABELS[presetType];
    }
    setForm(base);
    setFormOpen(true);
  }

  function openEdit(event: EventSummary) {
    setEditingEvent(event);
    setFieldErrors({});
    setFormError(null);
    setStatusMessage(null);
    setForm(eventToForm(event, timeZone));
    setFormOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setStatusMessage(null);

    if (!form.name.trim()) {
      setFieldErrors({ name: "Event name is required" });
      return;
    }
    if (!form.startDate || !form.startTime) {
      setFieldErrors({ startsAt: "Start date and time are required" });
      return;
    }

    const startsAt = zonedDateTimeToIso(form.startDate, form.startTime, timeZone);
    let endsAt: string | null = null;
    if (form.endDate || form.endTime) {
      const endDateValue = form.endDate || form.startDate;
      const endTimeValue = form.endTime || form.startTime;
      endsAt = zonedDateTimeToIso(endDateValue, endTimeValue, timeZone);
    }

    const body = {
      name: form.name.trim(),
      type: form.type === "" ? null : form.type,
      startsAt,
      endsAt,
      venueName: form.venueName,
      address: form.address,
      dressCode: form.dressCode,
      description: form.description,
      ...(editingEvent ? { expectedUpdatedAt: editingEvent.updatedAt } : {}),
    };

    setSubmitting(true);
    try {
      const response = await fetch(
        editingEvent ? `/api/events/${editingEvent.id}` : "/api/events",
        {
          method: editingEvent ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(payload?.error?.message ?? "Unable to save event.");
        return;
      }

      const payload = (await response.json()) as { data: EventSummary };
      setEvents((prev) =>
        sortChronologically(
          editingEvent
            ? prev.map((item) => (item.id === editingEvent.id ? payload.data : item))
            : [...prev, payload.data],
        ),
      );
      setFormOpen(false);
      setEditingEvent(null);
      setStatusMessage(
        editingEvent ? `Updated "${payload.data.name}".` : `Added "${payload.data.name}".`,
      );
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleArchive(item: EventSummary) {
    setArchivingId(item.id);
    setFormError(null);
    setStatusMessage(null);
    try {
      const response = await fetch(`/api/events/${item.id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to archive event.");
        return;
      }
      setConfirmArchiveId(null);
      if (includeArchived) {
        await refreshList(true);
      } else {
        setEvents((prev) => prev.filter((event) => event.id !== item.id));
      }
      setStatusMessage(`Archived "${item.name}".`);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setArchivingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-center justify-between gap-base">
        <div>
          <h1 className="font-editorial text-4xl font-semibold">Wedding Events</h1>
          <p className="mt-xs text-sm text-on-surface-secondary">All times in {timeZoneLabel(timeZone)}</p>
        </div>

        <div className="flex flex-wrap items-center gap-sm">
          <Button
            variant="outline"
            size="sm"
            isLoading={loadingList}
            onClick={() => refreshList(!includeArchived)}
          >
            {includeArchived ? "Hide Archived" : "Show Archived"}
          </Button>
          <Button onClick={() => openCreate()}>Add Event</Button>
        </div>
      </div>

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

      {formOpen ? (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-lg rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl"
        >
          <div className="flex items-center justify-between gap-base">
            <h2 className="text-base font-semibold leading-6 text-on-surface">
              {editingEvent ? `Edit ${editingEvent.name}` : "Add Wedding Event"}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFormOpen(false);
                setEditingEvent(null);
                setFieldErrors({});
              }}
            >
              Cancel
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              autoFocus
              label="Event name"
              name="name"
              placeholder="Mehendi Afternoon"
              required
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              error={fieldErrors.name}
            />
            <SelectField
              label="Event type"
              name="type"
              placeholder="Optional ceremony type"
              options={EVENT_TYPE_OPTIONS}
              value={form.type}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, type: event.target.value as EventType | "" }))
              }
              error={fieldErrors.type}
            />
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              label="Start date"
              name="startDate"
              type="date"
              required
              value={form.startDate}
              onChange={(event) => setForm((prev) => ({ ...prev, startDate: event.target.value }))}
              error={fieldErrors.startsAt}
            />
            <InputField
              label="Start time"
              name="startTime"
              type="time"
              required
              value={form.startTime}
              onChange={(event) => setForm((prev) => ({ ...prev, startTime: event.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              label="End date (optional)"
              name="endDate"
              type="date"
              value={form.endDate}
              onChange={(event) => setForm((prev) => ({ ...prev, endDate: event.target.value }))}
              error={fieldErrors.endsAt}
            />
            <InputField
              label="End time (optional)"
              name="endTime"
              type="time"
              value={form.endTime}
              onChange={(event) => setForm((prev) => ({ ...prev, endTime: event.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              label="Venue name"
              name="venueName"
              placeholder="Zenana Mahal Courtyard"
              value={form.venueName}
              onChange={(event) => setForm((prev) => ({ ...prev, venueName: event.target.value }))}
              error={fieldErrors.venueName}
            />
            <InputField
              label="Dress code"
              name="dressCode"
              placeholder="Green / Traditional"
              value={form.dressCode}
              onChange={(event) => setForm((prev) => ({ ...prev, dressCode: event.target.value }))}
              error={fieldErrors.dressCode}
            />
          </div>

          <InputField
            label="Address"
            name="address"
            placeholder="City Palace Complex, Udaipur"
            value={form.address}
            onChange={(event) => setForm((prev) => ({ ...prev, address: event.target.value }))}
            error={fieldErrors.address}
          />

          <TextAreaField
            label="Description"
            name="description"
            rows={3}
            placeholder="Share schedule notes or arrival instructions."
            value={form.description}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
            error={fieldErrors.description}
          />

          <div className="flex justify-end border-t border-outline pt-base">
            <Button type="submit" isLoading={submitting}>
              {submitting ? "Saving Event..." : editingEvent ? "Save Event Changes" : "Save Event"}
            </Button>
          </div>
        </form>
      ) : null}

      {events.length === 0 ? (
        <div className="flex flex-col gap-lg">
          <EmptyState
            icon={<Pavilion className="w-36 text-accent" />}
            title="No ceremonies scheduled yet"
            description="Add your Mehendi below, or choose a different ceremony above. You can fill in the venue later."
            action={<Button onClick={() => openCreate("MEHENDI")}>Add Mehendi</Button>}
          />
          <div className="flex flex-wrap justify-center gap-sm">
            {EVENT_TYPE_OPTIONS.map((option) => (
              <Button
                key={option.value}
                variant="outline"
                size="sm"
                onClick={() => openCreate(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <ol className="border-t border-outline-strong">
          {events.map((item) => {
            const isArchived = item.archivedAt !== null;
            const dateLabel = formatWeddingDate(item.startsAt, timeZone);
            const startTimeLabel = formatWeddingTime(item.startsAt, timeZone);
            const endTimeLabel = item.endsAt ? formatWeddingTime(item.endsAt, timeZone) : null;

            return (
              <li key={item.id} className="grid grid-cols-[3.75rem_minmax(0,1fr)] items-start gap-x-lg border-b border-outline sm:grid-cols-[5rem_minmax(0,1fr)_auto]">
                <div className="relative row-span-2 sm:row-span-1 h-full border-r border-outline-strong py-lg pr-base text-center text-primary" aria-hidden="true">
                  <span className="absolute -right-[5px] top-9 size-[9px] rotate-45 border border-accent bg-surface" />
                  <span className="block font-editorial text-4xl font-semibold leading-none lining-nums">{dateLabel.split(" ")[0]}</span>
                  <span className="text-sm font-medium">{dateLabel.split(" ")[1]?.slice(0, 3)}</span>
                </div>
                <div className="min-w-0 pt-lg [overflow-wrap:anywhere] sm:pb-lg">
                  <div className="flex flex-wrap items-center gap-sm">
                    <h2 className="font-editorial text-3xl font-semibold text-primary">{item.name}</h2>
                    {item.type && TYPE_LABELS[item.type].toLowerCase() !== item.name.toLowerCase() ?
                      <Badge variant="primary">{TYPE_LABELS[item.type]}</Badge> : null}
                    {isArchived && <Badge variant="neutral">Archived</Badge>}
                  </div>
                  <time dateTime={item.startsAt} className="my-xs block text-sm font-medium tabular-nums">
                    {dateLabel} · {startTimeLabel}
                    {endTimeLabel ? ` – ${endTimeLabel}` : ""}
                  </time>
                {(item.venueName || item.address || item.dressCode || item.description) ? (
                  <div className="flex flex-col gap-xs text-sm text-on-surface-secondary">
                    {item.venueName || item.address ? (
                      <p>
                        <span className="font-medium text-on-surface">Venue:</span>{" "}
                        {[item.venueName, item.address].filter(Boolean).join(", ")}
                      </p>
                    ) : null}
                    {item.dressCode ? (
                      <p>
                        <span className="font-medium text-on-surface">Dress code:</span>{" "}
                        {item.dressCode}
                      </p>
                    ) : null}
                    {item.description ? <p>{item.description}</p> : null}
                  </div>
                ) : null}

                </div>
                <div className="col-start-2 flex flex-wrap items-center gap-sm pb-base pt-sm sm:col-start-3 sm:max-w-[18rem] sm:justify-end sm:self-center sm:py-lg">
                  {!isArchived && (confirmArchiveId === item.id ? (
                      <div className="flex flex-wrap items-center gap-sm">
                        <span
                          role={item.invitedGuestCount && item.invitedGuestCount > 0 ? "alert" : undefined}
                          className={`text-[13px] ${
                            item.invitedGuestCount && item.invitedGuestCount > 0
                              ? "font-medium text-on-warning-subtle"
                              : "text-on-surface-secondary"
                          }`}
                        >
                          {item.invitedGuestCount && item.invitedGuestCount > 0
                            ? `${item.invitedGuestCount} ${
                                item.invitedGuestCount === 1
                                  ? "guest invitation is"
                                  : "guest invitations are"
                              } linked to this event. Archiving hides it from future invitations.`
                            : "Archive this event? It stays linked to existing records."}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmArchiveId(null)}
                        >
                          Keep Event
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          isLoading={archivingId === item.id}
                          onClick={() => handleArchive(item)}
                        >
                          Confirm Archive
                        </Button>
                      </div>
                    ) : (
                      <>
                        <Button variant="outline" size="sm" onClick={() => openEdit(item)}>
                          Edit Event
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmArchiveId(item.id)}
                        >
                          Archive
                        </Button>
                      </>
                    ))}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
