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
import { isoToZonedDateAndTime } from "@/lib/timezone";
import { formatINR, formatWeddingDate } from "@/lib/format";
import { formatPaiseForInput, parseRupeesToPaise } from "@/lib/money";
import type { ExpenseCategory } from "@/modules/expenses/models";
import type { ExpenseSummary, ExpenseSummaryReport } from "@/modules/expenses/service";
import type { PagePagination } from "@/server/http/response";

export interface ExpenseOption {
  id: string;
  name: string;
}

const CATEGORY_OPTIONS: ReadonlyArray<{ value: ExpenseCategory; label: string }> = [
  { value: "VENUE", label: "Venue" },
  { value: "CATERING", label: "Catering" },
  { value: "PHOTOGRAPHY", label: "Photography" },
  { value: "VIDEOGRAPHY", label: "Videography" },
  { value: "DECORATION", label: "Decoration" },
  { value: "CLOTHING", label: "Clothing" },
  { value: "JEWELLERY", label: "Jewellery" },
  { value: "ENTERTAINMENT", label: "Entertainment" },
  { value: "INVITATIONS", label: "Invitations" },
  { value: "GIFTS", label: "Gifts" },
  { value: "TRAVEL", label: "Travel" },
  { value: "MAKEUP", label: "Makeup" },
  { value: "OTHER", label: "Other" },
];

const CATEGORY_LABELS = Object.fromEntries(
  CATEGORY_OPTIONS.map((option) => [option.value, option.label]),
) as Record<ExpenseCategory, string>;

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

interface FilterState {
  category: ExpenseCategory | "";
  eventId: string;
  vendorId: string;
  from: string;
  to: string;
}

const EMPTY_FILTERS: FilterState = {
  category: "",
  eventId: "",
  vendorId: "",
  from: "",
  to: "",
};

interface ExpenseFormState {
  title: string;
  amountRupees: string;
  expenseDate: string;
  category: ExpenseCategory | "";
  eventId: string;
  vendorId: string;
  notes: string;
}

function createEmptyForm(defaultDate: string): ExpenseFormState {
  return {
    title: "",
    amountRupees: "",
    expenseDate: defaultDate,
    category: "",
    eventId: "",
    vendorId: "",
    notes: "",
  };
}

function buildFilterParams(filters: FilterState): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.category) params.set("category", filters.category);
  if (filters.eventId) params.set("eventId", filters.eventId);
  if (filters.vendorId) params.set("vendorId", filters.vendorId);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  return params;
}

function buildExpensesQueryString(filters: FilterState, page: number, limit: number) {
  const params = buildFilterParams(filters);
  params.set("page", String(page));
  params.set("limit", String(limit));
  return params.toString();
}

export interface ExpensesManagerProps {
  initialExpenses: ExpenseSummary[];
  initialPagination: PagePagination;
  initialSummary?: ExpenseSummaryReport;
  activeEvents: ExpenseOption[];
  activeVendors: ExpenseOption[];
  timeZone: string;
}

export function ExpensesManager({
  initialExpenses,
  initialPagination,
  initialSummary,
  activeEvents,
  activeVendors,
  timeZone,
}: ExpensesManagerProps) {
  const [expenses, setExpenses] = useState<ExpenseSummary[]>(initialExpenses);
  const [pagination, setPagination] = useState<PagePagination>(initialPagination);
  const [summary, setSummary] = useState<ExpenseSummaryReport | null>(initialSummary ?? null);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [loadingList, setLoadingList] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseSummary | null>(null);
  const [form, setForm] = useState<ExpenseFormState>(() => createEmptyForm(""));
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function refreshSummary(nextFilters = filters) {
    if (!initialSummary) return;
    try {
      const qs = buildFilterParams(nextFilters).toString();
      const response = await fetch(qs ? `/api/expenses/summary?${qs}` : "/api/expenses/summary");
      if (!response.ok) return;
      const payload = (await response.json()) as { data: ExpenseSummaryReport };
      setSummary(payload.data);
    } catch {
      // Non-blocking summary refresh
    }
  }

  async function fetchExpenses(nextFilters = filters, nextPage = 1) {
    setLoadingList(true);
    setFormError(null);
    try {
      const qs = buildExpensesQueryString(nextFilters, nextPage, pagination.limit);
      const response = await fetch(`/api/expenses?${qs}`);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to load expenses.");
        return;
      }
      const payload = (await response.json()) as {
        data: ExpenseSummary[];
        pagination: PagePagination;
      };
      setExpenses(payload.data);
      setPagination(payload.pagination);
      setFilters(nextFilters);
      void refreshSummary(nextFilters);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setLoadingList(false);
    }
  }

  function hasActiveFilters(): boolean {
    return Boolean(
      filters.category || filters.eventId || filters.vendorId || filters.from || filters.to,
    );
  }

  function openCreate() {
    setEditingExpense(null);
    setForm(createEmptyForm(isoToZonedDateAndTime(new Date().toISOString(), timeZone).date));
    setFieldErrors({});
    setFormError(null);
    setStatusMessage(null);
    setFormOpen(true);
  }

  function openEdit(expense: ExpenseSummary) {
    setEditingExpense(expense);
    setFieldErrors({});
    setFormError(null);
    setStatusMessage(null);
    setForm({
      title: expense.title,
      amountRupees: formatPaiseForInput(expense.amountPaise),
      expenseDate: expense.expenseDate,
      category: expense.category,
      eventId: expense.eventId ?? "",
      vendorId: expense.vendorId ?? "",
      notes: expense.notes ?? "",
    });
    setFormOpen(true);
  }

  const eventOptions = [
    ...activeEvents.map((e) => ({ value: e.id, label: e.name })),
    ...(editingExpense?.event &&
    editingExpense.event.archivedAt !== null &&
    !activeEvents.some((e) => e.id === editingExpense.event!.id)
      ? [{ value: editingExpense.event.id, label: `${editingExpense.event.name} (archived)` }]
      : []),
  ];

  const vendorOptions = [
    ...activeVendors.map((v) => ({ value: v.id, label: v.name })),
    ...(editingExpense?.vendor &&
    editingExpense.vendor.archivedAt !== null &&
    !activeVendors.some((v) => v.id === editingExpense.vendor!.id)
      ? [{ value: editingExpense.vendor.id, label: `${editingExpense.vendor.name} (archived)` }]
      : []),
  ];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setStatusMessage(null);

    if (!form.title.trim()) {
      setFieldErrors({ title: "Expense title is required" });
      return;
    }
    const parsedAmount = parseRupeesToPaise(form.amountRupees);
    if (!parsedAmount.ok) {
      setFieldErrors({ amountPaise: parsedAmount.error });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.expenseDate)) {
      setFieldErrors({ expenseDate: "Enter a valid expense date" });
      return;
    }
    if (!form.category) {
      setFieldErrors({ category: "Select an expense category" });
      return;
    }

    const body = {
      title: form.title.trim(),
      amountPaise: parsedAmount.value,
      currency: "INR" as const,
      expenseDate: form.expenseDate,
      category: form.category,
      eventId: form.eventId || null,
      vendorId: form.vendorId || null,
      notes: form.notes,
      ...(editingExpense ? { expectedUpdatedAt: editingExpense.updatedAt } : {}),
    };

    setSubmitting(true);
    try {
      const response = await fetch(
        editingExpense ? `/api/expenses/${editingExpense.id}` : "/api/expenses",
        {
          method: editingExpense ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(payload?.error?.message ?? "Unable to save expense.");
        return;
      }

      const payload = (await response.json()) as { data: ExpenseSummary };
      setFormOpen(false);
      setEditingExpense(null);
      setStatusMessage(
        editingExpense ? `Updated "${payload.data.title}".` : `Added "${payload.data.title}".`,
      );
      await fetchExpenses(filters, editingExpense ? pagination.page : 1);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(expense: ExpenseSummary) {
    setBusyId(expense.id);
    setFormError(null);
    setStatusMessage(null);
    try {
      const response = await fetch(`/api/expenses/${expense.id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to delete expense.");
        return;
      }
      setConfirmDeleteId(null);
      setStatusMessage(`Deleted "${expense.title}".`);
      await fetchExpenses(filters, pagination.page);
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
            Expenses
          </p>
          <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
            Expense Records
          </h1>
          <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
            Track wedding payments in INR against ceremonies and booked vendors.
          </p>
        </div>

        <Button onClick={openCreate}>Add Expense</Button>
      </div>

      {summary ? (
        <section
          aria-label="Expense summary"
          className="grid grid-cols-1 gap-base rounded-md border border-outline bg-surface-elevated p-lg lg:grid-cols-12"
        >
          <div className="flex flex-col justify-center gap-xs lg:col-span-4 lg:border-r lg:border-outline lg:pr-lg">
            <p className="text-xs font-medium uppercase leading-4 tracking-[0.12em] text-on-surface-secondary">
              {hasActiveFilters() ? "Filtered Spending" : "Total Wedding Expense"}
            </p>
            <p className="font-editorial text-[34px] font-medium leading-[40px] lining-nums tabular-nums text-primary">
              {formatINR(summary.totalExpensePaise)}
            </p>
            <p className="text-[13px] text-on-surface-secondary">
              Across {summary.byCategory.length}{" "}
              {summary.byCategory.length === 1 ? "category" : "categories"}
            </p>
          </div>

          <div className="flex flex-col gap-sm lg:col-span-8">
            <p className="text-xs font-medium uppercase leading-4 tracking-[0.12em] text-on-surface-secondary">
              Breakdown by Category
            </p>
            {summary.byCategory.length === 0 ? (
              <p className="text-sm text-on-surface-secondary">
                No spending recorded for the current selection.
              </p>
            ) : (
              <ul className="flex flex-col gap-sm">
                {summary.byCategory.map((item) => {
                  const pct =
                    summary.totalExpensePaise > 0
                      ? Math.round((item.amountPaise / summary.totalExpensePaise) * 100)
                      : 0;
                  return (
                    <li key={item.category} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-base text-sm">
                        <span className="font-medium text-on-surface">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        <span className="tabular-nums text-on-surface">
                          {formatINR(item.amountPaise)}{" "}
                          <span className="text-[12px] text-on-surface-secondary">({pct}%)</span>
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
                      >
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      ) : null}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-base rounded-md border border-outline bg-surface-elevated p-base sm:grid-cols-2 lg:grid-cols-5">
        <SelectField
          label="Category"
          placeholder="All categories"
          options={CATEGORY_OPTIONS}
          value={filters.category}
          onChange={(event) =>
            void fetchExpenses(
              { ...filters, category: event.target.value as ExpenseCategory | "" },
              1,
            )
          }
        />
        <SelectField
          label="Event"
          placeholder="All events"
          options={activeEvents.map((e) => ({ value: e.id, label: e.name }))}
          value={filters.eventId}
          onChange={(event) => void fetchExpenses({ ...filters, eventId: event.target.value }, 1)}
        />
        <SelectField
          label="Vendor"
          placeholder="All vendors"
          options={activeVendors.map((v) => ({ value: v.id, label: v.name }))}
          value={filters.vendorId}
          onChange={(event) => void fetchExpenses({ ...filters, vendorId: event.target.value }, 1)}
        />
        <InputField
          label="From date"
          type="date"
          value={filters.from}
          onChange={(event) => void fetchExpenses({ ...filters, from: event.target.value }, 1)}
        />
        <InputField
          label="To date"
          type="date"
          value={filters.to}
          onChange={(event) => void fetchExpenses({ ...filters, to: event.target.value }, 1)}
        />
      </div>

      {hasActiveFilters() ? (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void fetchExpenses(EMPTY_FILTERS, 1)}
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

      {formOpen ? (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-lg rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl"
        >
          <div className="flex items-center justify-between gap-base">
            <h2 className="text-base font-semibold leading-6 text-on-surface">
              {editingExpense ? `Edit ${editingExpense.title}` : "Add Wedding Expense"}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFormOpen(false);
                setEditingExpense(null);
                setFieldErrors({});
              }}
            >
              Cancel
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              label="Expense title"
              name="title"
              placeholder="Photographer advance"
              required
              value={form.title}
              onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              error={fieldErrors.title}
            />
            <InputField
              label="Amount in INR"
              name="amountRupees"
              type="text"
              inputMode="decimal"
              placeholder="50000.00"
              required
              hint="Up to 2 decimal places; stored in exact integer paise."
              value={form.amountRupees}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, amountRupees: event.target.value }))
              }
              error={fieldErrors.amountPaise}
            />
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <SelectField
              label="Category"
              name="category"
              placeholder="Select a category"
              options={CATEGORY_OPTIONS}
              required
              value={form.category}
              onChange={(event) =>
                setForm((prev) => ({
                  ...prev,
                  category: event.target.value as ExpenseCategory | "",
                }))
              }
              error={fieldErrors.category}
            />
            <InputField
              label="Expense date"
              name="expenseDate"
              type="date"
              required
              value={form.expenseDate}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, expenseDate: event.target.value }))
              }
              error={fieldErrors.expenseDate}
            />
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <SelectField
              label="Event (optional)"
              name="eventId"
              placeholder="General wedding expense"
              options={eventOptions}
              value={form.eventId}
              onChange={(event) => setForm((prev) => ({ ...prev, eventId: event.target.value }))}
              error={fieldErrors.eventId}
            />
            <SelectField
              label="Vendor (optional)"
              name="vendorId"
              placeholder="No vendor linked"
              options={vendorOptions}
              value={form.vendorId}
              onChange={(event) => setForm((prev) => ({ ...prev, vendorId: event.target.value }))}
              error={fieldErrors.vendorId}
            />
          </div>

          <TextAreaField
            label="Notes (optional)"
            name="notes"
            rows={2}
            placeholder="Receipt number, payment mode, or milestone note."
            value={form.notes}
            onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
            error={fieldErrors.notes}
          />

          <div className="flex justify-end border-t border-outline pt-base">
            <Button type="submit" isLoading={submitting}>
              {submitting ? "Saving Expense..." : editingExpense ? "Save Expense Changes" : "Save Expense"}
            </Button>
          </div>
        </form>
      ) : null}

      {expenses.length === 0 ? (
        <EmptyState
          title={hasActiveFilters() ? "No matching expenses" : "No expenses recorded yet"}
          description={
            hasActiveFilters()
              ? "Try adjusting your filters to view other recorded expenses."
              : "Record advances, deposits, and payments in INR to track wedding spending."
          }
          action={
            hasActiveFilters() ? (
              <Button variant="outline" onClick={() => void fetchExpenses(EMPTY_FILTERS, 1)}>
                Clear Filters
              </Button>
            ) : (
              <Button onClick={openCreate}>Add First Expense</Button>
            )
          }
        />
      ) : (
        <>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Expense</TableHeaderCell>
                <TableHeaderCell>Category</TableHeaderCell>
                <TableHeaderCell>Date</TableHeaderCell>
                <TableHeaderCell>Event</TableHeaderCell>
                <TableHeaderCell>Vendor</TableHeaderCell>
                <TableHeaderCell align="right">Amount</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {expenses.map((expense) => (
                <TableRow key={expense.id}>
                  <TableCell>
                    <p className="font-medium">{expense.title}</p>
                    {expense.notes ? (
                      <p className="text-[12px] text-on-surface-secondary">{expense.notes}</p>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Badge variant="primary">{CATEGORY_LABELS[expense.category]}</Badge>
                  </TableCell>
                  <TableCell numeric>{formatWeddingDate(expense.expenseDate)}</TableCell>
                  <TableCell className="text-on-surface-secondary">
                    {expense.event
                      ? expense.event.archivedAt
                        ? `${expense.event.name} (archived)`
                        : expense.event.name
                      : "General"}
                  </TableCell>
                  <TableCell className="text-on-surface-secondary">
                    {expense.vendor
                      ? expense.vendor.archivedAt
                        ? `${expense.vendor.name} (archived)`
                        : expense.vendor.name
                      : "—"}
                  </TableCell>
                  <TableCell align="right" numeric className="font-semibold">
                    {formatINR(expense.amountPaise)}
                  </TableCell>
                  <TableCell align="right">
                    {confirmDeleteId === expense.id ? (
                      <div className="flex flex-wrap justify-end gap-xs">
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
                          isLoading={busyId === expense.id}
                          onClick={() => void handleDelete(expense)}
                        >
                          Confirm Delete
                        </Button>
                      </div>
                    ) : (
                      <div className="flex justify-end gap-xs">
                        <Button variant="outline" size="sm" onClick={() => openEdit(expense)}>
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteId(expense.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {pagination.totalPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-base">
              <p className="text-[13px] tabular-nums text-on-surface-secondary">
                Page {pagination.page} of {pagination.totalPages} · {pagination.total} expenses
              </p>
              <div className="flex gap-sm">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1 || loadingList}
                  onClick={() => void fetchExpenses(filters, pagination.page - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages || loadingList}
                  onClick={() => void fetchExpenses(filters, pagination.page + 1)}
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
