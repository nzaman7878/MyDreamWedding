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
import { cn, formatWeddingDate } from "@/lib/format";
import { isoToZonedDateAndTime, zonedDateTimeToIso } from "@/lib/timezone";
import type { PagePagination } from "@/server/http/response";
import type { TaskPriority, TaskStatus } from "@/modules/tasks/models";
import { isTaskOverdue } from "@/modules/tasks/overdue";
import type { TaskSummary } from "@/modules/tasks/service";

export type TaskViewTab = "all" | "mine" | "completed";

export interface TaskMemberOption {
  membershipId: string;
  name: string;
  role: "ADMIN" | "MANAGER";
}

export interface TaskEventOption {
  id: string;
  name: string;
}

const VIEW_TABS: ReadonlyArray<{ id: TaskViewTab; label: string }> = [
  { id: "all", label: "All Tasks" },
  { id: "mine", label: "My Tasks" },
  { id: "completed", label: "Completed" },
];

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

interface FilterState {
  status: TaskStatus | "";
  priority: TaskPriority | "";
  eventId: string;
  assignedMembershipId: string;
}

const EMPTY_FILTERS: FilterState = {
  status: "",
  priority: "",
  eventId: "",
  assignedMembershipId: "",
};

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

function buildTasksQueryString(view: TaskViewTab, filters: FilterState, page: number, limit: number) {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));

  if (view === "mine") {
    params.set("mine", "true");
  }
  if (view === "completed") {
    params.set("status", "COMPLETED");
  } else if (filters.status) {
    params.set("status", filters.status);
  }
  if (filters.priority) {
    params.set("priority", filters.priority);
  }
  if (filters.eventId) {
    params.set("eventId", filters.eventId);
  }
  if (view !== "mine" && filters.assignedMembershipId) {
    params.set("assignedMembershipId", filters.assignedMembershipId);
  }
  return params.toString();
}

export interface TasksManagerProps {
  initialTasks: TaskSummary[];
  initialPagination?: PagePagination;
  members: TaskMemberOption[];
  activeEvents: TaskEventOption[];
  timeZone: string;
}

export function TasksManager({
  initialTasks,
  initialPagination,
  members,
  activeEvents,
  timeZone,
}: TasksManagerProps) {
  const [tasks, setTasks] = useState<TaskSummary[]>(initialTasks);
  const [pagination, setPagination] = useState<PagePagination>(
    initialPagination ?? {
      page: 1,
      limit: 20,
      total: initialTasks.length,
      totalPages: initialTasks.length > 0 ? 1 : 0,
    },
  );
  const [activeView, setActiveView] = useState<TaskViewTab>("all");
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [loadingList, setLoadingList] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskSummary | null>(null);
  const [form, setForm] = useState<TaskFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function fetchTasks(
    nextView = activeView,
    nextFilters = filters,
    nextPage = 1,
  ) {
    setLoadingList(true);
    setFormError(null);
    try {
      const qs = buildTasksQueryString(nextView, nextFilters, nextPage, pagination.limit);
      const response = await fetch(`/api/tasks?${qs}`);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to load tasks.");
        return;
      }
      const payload = (await response.json()) as {
        data: TaskSummary[];
        pagination: PagePagination;
      };
      setTasks(payload.data);
      setPagination(payload.pagination);
      setActiveView(nextView);
      setFilters(nextFilters);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setLoadingList(false);
    }
  }

  function handleViewChange(nextView: TaskViewTab) {
    const nextFilters = { ...filters };
    if (nextView === "completed") {
      nextFilters.status = "";
    }
    if (nextView === "mine") {
      nextFilters.assignedMembershipId = "";
    }
    void fetchTasks(nextView, nextFilters, 1);
  }

  function handleFilterChange<K extends keyof FilterState>(key: K, value: FilterState[K]) {
    const nextFilters = { ...filters, [key]: value };
    void fetchTasks(activeView, nextFilters, 1);
  }

  function hasActiveFilters(): boolean {
    return Boolean(
      filters.priority ||
        filters.eventId ||
        (activeView !== "completed" && filters.status) ||
        (activeView !== "mine" && filters.assignedMembershipId),
    );
  }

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
      setStatusMessage(
        editingTask ? `Updated "${payload.data.title}".` : `Added "${payload.data.title}".`,
      );
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(task: TaskSummary, nextStatus: TaskStatus) {
    if (nextStatus === task.status) return;
    const previousTask = task;

    setBusyId(task.id);
    setFormError(null);
    setStatusMessage(null);
    // Optimistically reflect the chosen status; revert strictly on failure.
    setTasks((prev) =>
      prev.map((item) => (item.id === task.id ? { ...item, status: nextStatus } : item)),
    );

    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, expectedVersion: task.version }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setTasks((prev) =>
          prev.map((item) => (item.id === previousTask.id ? previousTask : item)),
        );
        setFormError(payload?.error?.message ?? "Unable to update task status.");
        return;
      }

      const payload = (await response.json()) as { data: TaskSummary };
      const shouldRemoveFromCompletedView =
        activeView === "completed" && payload.data.status !== "COMPLETED";
      const shouldRemoveFromStatusFilter =
        activeView !== "completed" && filters.status !== "" && payload.data.status !== filters.status;

      if (shouldRemoveFromCompletedView || shouldRemoveFromStatusFilter) {
        setTasks((prev) => prev.filter((item) => item.id !== task.id));
        setPagination((prev) => ({ ...prev, total: Math.max(0, prev.total - 1) }));
      } else {
        setTasks((prev) => prev.map((item) => (item.id === task.id ? payload.data : item)));
      }
      setStatusMessage(`Updated status for "${task.title}".`);
    } catch {
      setTasks((prev) => prev.map((item) => (item.id === previousTask.id ? previousTask : item)));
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
      setPagination((prev) => ({ ...prev, total: Math.max(0, prev.total - 1) }));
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

      {/* View tabs */}
      <div
        role="tablist"
        aria-label="Task views"
        className="flex flex-wrap gap-xs border-b border-outline pb-sm"
      >
        {VIEW_TABS.map((tab) => {
          const selected = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => handleViewChange(tab.id)}
              className={cn(
                "min-h-[44px] cursor-pointer rounded-sm px-base py-sm text-sm font-medium transition-colors duration-[120ms] ease-out",
                selected
                  ? "bg-primary-subtle text-primary"
                  : "text-on-surface-secondary hover:bg-surface-muted hover:text-on-surface",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-base rounded-md border border-outline bg-surface-elevated p-base sm:grid-cols-2 lg:grid-cols-4">
        {activeView !== "completed" ? (
          <SelectField
            label="Filter by status"
            placeholder="All statuses"
            options={STATUS_OPTIONS}
            value={filters.status}
            onChange={(event) => handleFilterChange("status", event.target.value as TaskStatus | "")}
          />
        ) : null}
        <SelectField
          label="Filter by priority"
          placeholder="All priorities"
          options={PRIORITY_OPTIONS}
          value={filters.priority}
          onChange={(event) =>
            handleFilterChange("priority", event.target.value as TaskPriority | "")
          }
        />
        <SelectField
          label="Filter by event"
          placeholder="All events"
          options={[
            { value: "none", label: "General (No event)" },
            ...activeEvents.map((event) => ({ value: event.id, label: event.name })),
          ]}
          value={filters.eventId}
          onChange={(event) => handleFilterChange("eventId", event.target.value)}
        />
        {activeView !== "mine" ? (
          <SelectField
            label="Filter by assignee"
            placeholder="All members"
            options={[
              { value: "none", label: "Unassigned" },
              ...members.map((member) => ({ value: member.membershipId, label: member.name })),
            ]}
            value={filters.assignedMembershipId}
            onChange={(event) => handleFilterChange("assignedMembershipId", event.target.value)}
          />
        ) : null}
      </div>

      {hasActiveFilters() ? (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void fetchTasks(activeView, EMPTY_FILTERS, 1)}
          >
            Clear Filters
          </Button>
        </div>
      ) : null}

      {formError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-base rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-sm leading-[22px] text-on-error-subtle"
        >
          <span>{formError}</span>
          <Button
            variant="outline"
            size="sm"
            isLoading={loadingList}
            onClick={() => void fetchTasks(activeView, filters, pagination.page)}
          >
            Reload Tasks
          </Button>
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
          title={hasActiveFilters() || activeView !== "all" ? "No matching tasks" : "No tasks added yet"}
          description={
            hasActiveFilters() || activeView !== "all"
              ? "Try switching views or clearing filters to see other wedding tasks."
              : "Create tasks to keep outfits, ceremonies, vendors, and family duties on track."
          }
          action={
            hasActiveFilters() ? (
              <Button
                variant="outline"
                onClick={() => void fetchTasks(activeView, EMPTY_FILTERS, 1)}
              >
                Clear Filters
              </Button>
            ) : (
              <Button onClick={openCreate}>Add First Task</Button>
            )
          }
        />
      ) : (
        <>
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
                const overdue = isTaskOverdue(task.dueDate, task.status, timeZone);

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
                        id={`task-status-${task.id}`}
                        name={`task-status-${task.id}`}
                        aria-label={`Status for ${task.title}`}
                        value={task.status}
                        disabled={busyId === task.id}
                        onChange={(event) =>
                          void handleStatusChange(task, event.target.value as TaskStatus)
                        }
                        className="min-h-[44px] rounded-sm border border-outline-strong bg-surface-elevated px-sm py-xs text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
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
                            onClick={() => void handleDelete(task)}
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

          {pagination.totalPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-base">
              <p className="text-[13px] tabular-nums text-on-surface-secondary">
                Page {pagination.page} of {pagination.totalPages} · {pagination.total} tasks
              </p>
              <div className="flex gap-sm">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1 || loadingList}
                  onClick={() => void fetchTasks(activeView, filters, pagination.page - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages || loadingList}
                  onClick={() => void fetchTasks(activeView, filters, pagination.page + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
