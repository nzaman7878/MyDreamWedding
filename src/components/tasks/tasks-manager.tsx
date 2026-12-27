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
  TextAreaField,
} from "@/components/ui";
import { formatWeddingDate } from "@/lib/format";
import { isoToZonedDateAndTime, zonedDateTimeToIso } from "@/lib/timezone";
import type { TaskPriority, TaskStatus } from "@/modules/tasks/models";
import type { TaskSummary } from "@/modules/tasks/service";

export interface TaskMemberOption {
  membershipId: string;
  name: string;
  role: "ADMIN" | "MANAGER";
}

export interface TaskEventOption {
  id: string;
  name: string;
}

const PRIORITY_OPTIONS = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
] as const;

const STATUS_OPTIONS = [
  { value: "TODO", label: "To Do" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "COMPLETED", label: "Completed" },
] as const;

const PRIORITY_BADGE: Record<TaskPriority, { label: string; variant: "neutral" | "warning" | "error" }> = {
  LOW: { label: "Low", variant: "neutral" },
  MEDIUM: { label: "Medium", variant: "warning" },
  HIGH: { label: "High", variant: "error" },
};

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

interface TaskFormState {
  title: string;
  description: string;
  assignedMembershipId: string;
  eventId: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
}

const EMPTY_FORM: TaskFormState = {
  title: "",
  description: "",
  assignedMembershipId: "",
  eventId: "",
  dueDate: "",
  priority: "MEDIUM",
  status: "TODO",
};

function todayInTimeZone(timeZone: string): string {
  return isoToZonedDateAndTime(new Date().toISOString(), timeZone).date;
}

function isTaskOverdue(task: TaskSummary, timeZone: string): boolean {
  if (!task.dueDate || task.status === "COMPLETED") return false;
  const dueLocal = isoToZonedDateAndTime(task.dueDate, timeZone).date;
  return dueLocal < todayInTimeZone(timeZone);
}

export interface TasksManagerProps {
  initialTasks: TaskSummary[];
  members: TaskMemberOption[];
  activeEvents: TaskEventOption[];
  timeZone: string;
}

export function TasksManager({
  initialTasks,
  members,
  activeEvents,
  timeZone,
}: TasksManagerProps) {
  const [tasks, setTasks] = useState<TaskSummary[]>(initialTasks);
  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskSummary | null>(null);
  const [form, setForm] = useState<TaskFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function openCreate() {
    setEditingTask(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormError(null);
    setStatusMessage(null);
    setFormOpen(true);
  }

  function openEdit(task: TaskSummary) {
    setEditingTask(task);
    setFieldErrors({});
    setFormError(null);
    setStatusMessage(null);
    setForm({
      title: task.title,
      description: task.description ?? "",
      assignedMembershipId: task.assignedMembershipId ?? "",
      eventId: task.eventId ?? "",
      dueDate: task.dueDate ? isoToZonedDateAndTime(task.dueDate, timeZone).date : "",
      priority: task.priority,
      status: task.status,
    });
    setFormOpen(true);
  }

  const memberSelectOptions = (() => {
    const options = members.map((member) => ({
      value: member.membershipId,
      label: `${member.name} (${member.role === "ADMIN" ? "Admin" : "Manager"})`,
    }));
    if (
      editingTask?.assignedMembershipId &&
      editingTask.assignee?.isFormerMember &&
      !options.some((opt) => opt.value === editingTask.assignedMembershipId)
    ) {
      options.unshift({
        value: editingTask.assignedMembershipId,
        label: "Former member (retained)",
      });
    }
    return options;
  })();

  const eventSelectOptions = (() => {
    const options = activeEvents.map((event) => ({
      value: event.id,
      label: event.name,
    }));
    if (
      editingTask?.eventId &&
      editingTask.event?.archivedAt &&
      !options.some((opt) => opt.value === editingTask.eventId)
    ) {
      options.unshift({
        value: editingTask.eventId,
        label: `${editingTask.event.name} (archived)`,
      });
    }
    return options;
  })();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setStatusMessage(null);

    if (!form.title.trim()) {
      setFieldErrors({ title: "Task title is required" });
      return;
    }

    let dueDateIso: string | null = null;
    if (form.dueDate) {
      const existingLocalDate = editingTask?.dueDate
        ? isoToZonedDateAndTime(editingTask.dueDate, timeZone).date
        : null;
      // Preserve exact stored timestamp precision when date is unchanged.
      dueDateIso =
        existingLocalDate === form.dueDate && editingTask?.dueDate
          ? editingTask.dueDate
          : zonedDateTimeToIso(form.dueDate, "00:00", timeZone);
    }

    const body = {
      title: form.title.trim(),
      description: form.description,
      assignedMembershipId: form.assignedMembershipId || null,
      eventId: form.eventId || null,
      dueDate: dueDateIso,
      priority: form.priority,
      status: form.status,
      ...(editingTask ? { expectedVersion: editingTask.version } : {}),
    };

    setSubmitting(true);
    try {
      const response = await fetch(editingTask ? `/api/tasks/${editingTask.id}` : "/api/tasks", {
        method: editingTask ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(payload?.error?.message ?? "Unable to save task.");
        return;
      }

      const payload = (await response.json()) as { data: TaskSummary };
      setTasks((prev) =>
        editingTask
          ? prev.map((item) => (item.id === editingTask.id ? payload.data : item))
          : [payload.data, ...prev],
      );
      setFormOpen(false);
      setEditingTask(null);
      setStatusMessage(editingTask ? `Updated "${payload.data.title}".` : `Added "${payload.data.title}".`);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(task: TaskSummary, nextStatus: TaskStatus) {
    if (nextStatus === task.status) return;
    setBusyId(task.id);
    setFormError(null);
    setStatusMessage(null);
    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, expectedVersion: task.version }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to update task status.");
        return;
      }

      const payload = (await response.json()) as { data: TaskSummary };
      setTasks((prev) => prev.map((item) => (item.id === task.id ? payload.data : item)));
      setStatusMessage(`Updated status for "${task.title}".`);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(task: TaskSummary) {
    setBusyId(task.id);
    setFormError(null);
    setStatusMessage(null);
    try {
      const response = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to delete task.");
        return;
      }
      setConfirmDeleteId(null);
      setTasks((prev) => prev.filter((item) => item.id !== task.id));
      setStatusMessage(`Deleted "${task.title}".`);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-xl">
      <div className="flex flex-wrap items-start justify-between gap-base border-b border-outline pb-lg">
        <div>
          <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
            Planning
          </p>
          <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
            Wedding Tasks
          </h1>
          <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
            Assign responsibilities to family members and link tasks to specific ceremonies.
          </p>
        </div>

        <Button onClick={openCreate}>Add Task</Button>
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
              {editingTask ? `Edit ${editingTask.title}` : "Add Wedding Task"}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFormOpen(false);
                setEditingTask(null);
                setFieldErrors({});
              }}
            >
              Cancel
            </Button>
          </div>

          <InputField
            label="Task title"
            name="title"
            placeholder="Finalise Mehendi seating layout"
            required
            value={form.title}
            onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
            error={fieldErrors.title}
          />

          <TextAreaField
            label="Description (optional)"
            name="description"
            rows={3}
            placeholder="Add context, vendor notes, or checklist details."
            value={form.description}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
            error={fieldErrors.description}
          />

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <SelectField
              label="Assigned to"
              name="assignedMembershipId"
              placeholder="Unassigned"
              options={memberSelectOptions}
              value={form.assignedMembershipId}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, assignedMembershipId: event.target.value }))
              }
              error={fieldErrors.assignedMembershipId}
            />
            <SelectField
              label="Related event"
              name="eventId"
              placeholder="General wedding task"
              options={eventSelectOptions}
              value={form.eventId}
              onChange={(event) => setForm((prev) => ({ ...prev, eventId: event.target.value }))}
              error={fieldErrors.eventId}
            />
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-3">
            <InputField
              label="Due date (optional)"
              name="dueDate"
              type="date"
              value={form.dueDate}
              onChange={(event) => setForm((prev) => ({ ...prev, dueDate: event.target.value }))}
              error={fieldErrors.dueDate}
            />
            <SelectField
              label="Priority"
              name="priority"
              options={PRIORITY_OPTIONS}
              value={form.priority}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, priority: event.target.value as TaskPriority }))
              }
              error={fieldErrors.priority}
            />
            <SelectField
              label="Status"
              name="status"
              options={STATUS_OPTIONS}
              value={form.status}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, status: event.target.value as TaskStatus }))
              }
              error={fieldErrors.status}
            />
          </div>

          <div className="flex justify-end border-t border-outline pt-base">
            <Button type="submit" isLoading={submitting}>
              {submitting ? "Saving Task..." : editingTask ? "Save Task Changes" : "Save Task"}
            </Button>
          </div>
        </form>
      ) : null}

      {tasks.length === 0 ? (
        <EmptyState
          title="No tasks added yet"
          description="Create tasks to keep outfits, ceremonies, vendors, and family duties on track."
          action={<Button onClick={openCreate}>Add First Task</Button>}
        />
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Task</TableHeaderCell>
              <TableHeaderCell>Assignee</TableHeaderCell>
              <TableHeaderCell>Event</TableHeaderCell>
              <TableHeaderCell>Due Date</TableHeaderCell>
              <TableHeaderCell>Priority</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell align="right">Actions</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {tasks.map((task) => {
              const priorityStyle = PRIORITY_BADGE[task.priority];
              const overdue = isTaskOverdue(task, timeZone);

              return (
                <TableRow key={task.id}>
                  <TableCell>
                    <p
                      className={
                        task.status === "COMPLETED"
                          ? "font-medium text-on-surface-secondary line-through"
                          : "font-medium text-on-surface"
                      }
                    >
                      {task.title}
                    </p>
                    {task.description ? (
                      <p className="mt-0.5 line-clamp-1 text-[12px] text-on-surface-secondary">
                        {task.description}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-on-surface-secondary">
                    {task.assignee ? (
                      <span className={task.assignee.isFormerMember ? "italic" : undefined}>
                        {task.assignee.name}
                      </span>
                    ) : (
                      "Unassigned"
                    )}
                  </TableCell>
                  <TableCell className="text-on-surface-secondary">
                    {task.event ? (
                      <span>
                        {task.event.name}
                        {task.event.archivedAt ? " (archived)" : ""}
                      </span>
                    ) : (
                      "General"
                    )}
                  </TableCell>
                  <TableCell numeric>
                    {task.dueDate ? (
                      <span className={overdue ? "font-medium text-error" : undefined}>
                        {formatWeddingDate(task.dueDate, timeZone)}
                        {overdue ? " · Overdue" : ""}
                      </span>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={priorityStyle.variant}>{priorityStyle.label}</Badge>
                  </TableCell>
                  <TableCell>
                    <select
                      aria-label={`Status for ${task.title}`}
                      value={task.status}
                      disabled={busyId === task.id}
                      onChange={(event) =>
                        handleStatusChange(task, event.target.value as TaskStatus)
                      }
                      className="min-h-[40px] rounded-sm border border-outline-strong bg-surface-elevated px-sm py-xs text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </TableCell>
                  <TableCell align="right">
                    {confirmDeleteId === task.id ? (
                      <div className="flex justify-end gap-xs">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          isLoading={busyId === task.id}
                          onClick={() => handleDelete(task)}
                        >
                          Confirm Delete
                        </Button>
                      </div>
                    ) : (
                      <div className="flex justify-end gap-xs">
                        <Button variant="outline" size="sm" onClick={() => openEdit(task)}>
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteId(task.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
