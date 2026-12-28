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
import { formatINR } from "@/lib/format";
import type { VendorCategory } from "@/modules/vendors/models";
import type { VendorSummary } from "@/modules/vendors/service";
import type { PagePagination } from "@/server/http/response";
import type { DiscoveredVendorPlace } from "@/server/places/osm";

export interface VendorEventOption {
  id: string;
  name: string;
}

const CATEGORY_OPTIONS: ReadonlyArray<{ value: VendorCategory; label: string }> = [
  { value: "VENUE", label: "Venue" },
  { value: "CATERER", label: "Caterer" },
  { value: "PHOTOGRAPHER", label: "Photographer" },
  { value: "VIDEOGRAPHER", label: "Videographer" },
  { value: "DECORATOR", label: "Decorator" },
  { value: "MAKEUP_ARTIST", label: "Makeup Artist" },
  { value: "MEHENDI_ARTIST", label: "Mehendi Artist" },
  { value: "DJ_ENTERTAINMENT", label: "DJ & Entertainment" },
  { value: "PANDIT_OFFICIANT", label: "Pandit / Officiant" },
  { value: "INVITATIONS", label: "Invitations" },
  { value: "ATTIRE_JEWELLERY", label: "Attire & Jewellery" },
  { value: "TRANSPORTATION", label: "Transportation" },
  { value: "CHOREOGRAPHER", label: "Choreographer" },
  { value: "WEDDING_PLANNER", label: "Wedding Planner" },
  { value: "OTHER", label: "Other" },
];

const CATEGORY_LABELS = Object.fromEntries(
  CATEGORY_OPTIONS.map((option) => [option.value, option.label]),
) as Record<VendorCategory, string>;

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

interface FilterState {
  search: string;
  category: VendorCategory | "";
  includeArchived: boolean;
}

const EMPTY_FILTERS: FilterState = {
  search: "",
  category: "",
  includeArchived: false,
};

interface VendorFormState {
  name: string;
  category: VendorCategory | "";
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  website: string;
  totalAgreedCostRupees: string;
  eventIds: string[];
  notes: string;
}

const EMPTY_FORM: VendorFormState = {
  name: "",
  category: "",
  contactPerson: "",
  phone: "",
  email: "",
  address: "",
  website: "",
  totalAgreedCostRupees: "",
  eventIds: [],
  notes: "",
};

function parseRupeesToPaise(input: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = input.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    return { ok: false, error: "Enter a valid amount in rupees (up to 2 decimal places)" };
  }
  const [rupeePart = "0", paisePart = ""] = trimmed.split(".");
  const normalizedPaise = paisePart.padEnd(2, "0");
  const total = BigInt(rupeePart) * 100n + BigInt(normalizedPaise);
  if (total > 100_000_000_000n) {
    return { ok: false, error: "Amount exceeds the allowed limit" };
  }
  return { ok: true, value: Number(total) };
}

function formatPaiseForInput(paise: number | null): string {
  if (paise === null) return "";
  const whole = Math.floor(paise / 100);
  const rem = paise % 100;
  return rem === 0 ? String(whole) : `${whole}.${String(rem).padStart(2, "0")}`;
}

function buildVendorsQueryString(filters: FilterState, page: number, limit: number) {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.category) params.set("category", filters.category);
  if (filters.includeArchived) params.set("includeArchived", "true");
  return params.toString();
}

interface DiscoveredResult extends DiscoveredVendorPlace {
  alreadySaved: boolean;
}

export interface VendorsManagerProps {
  initialVendors: VendorSummary[];
  initialPagination: PagePagination;
  activeEvents: VendorEventOption[];
  defaultLocation?: string | null;
}

export function VendorsManager({
  initialVendors,
  initialPagination,
  activeEvents,
  defaultLocation = null,
}: VendorsManagerProps) {
  const [activeTab, setActiveTab] = useState<"directory" | "discover">("directory");
  const [vendors, setVendors] = useState<VendorSummary[]>(initialVendors);
  const [pagination, setPagination] = useState<PagePagination>(initialPagination);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [searchDraft, setSearchDraft] = useState("");
  const [loadingList, setLoadingList] = useState(false);

  const [discoverCategory, setDiscoverCategory] = useState<VendorCategory>("VENUE");
  const [discoverQuery, setDiscoverQuery] = useState("");
  const [discoverLocation, setDiscoverLocation] = useState(defaultLocation ?? "");
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverHasSearched, setDiscoverHasSearched] = useState(false);
  const [discoverResults, setDiscoverResults] = useState<DiscoveredResult[]>([]);
  const [discoverLocationUsed, setDiscoverLocationUsed] = useState<string | null>(defaultLocation);
  const [savingPlaceId, setSavingPlaceId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<VendorSummary | null>(null);
  const [form, setForm] = useState<VendorFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function fetchVendors(nextFilters = filters, nextPage = 1) {
    setLoadingList(true);
    setFormError(null);
    try {
      const qs = buildVendorsQueryString(nextFilters, nextPage, pagination.limit);
      const response = await fetch(`/api/vendors?${qs}`);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to load vendors.");
        return;
      }
      const payload = (await response.json()) as {
        data: VendorSummary[];
        pagination: PagePagination;
      };
      setVendors(payload.data);
      setPagination(payload.pagination);
      setFilters(nextFilters);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setLoadingList(false);
    }
  }

  function hasActiveFilters(): boolean {
    return Boolean(filters.search.trim() || filters.category);
  }

  function openCreate() {
    setEditingVendor(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormError(null);
    setStatusMessage(null);
    setFormOpen(true);
  }

  function openEdit(vendor: VendorSummary) {
    setEditingVendor(vendor);
    setFieldErrors({});
    setFormError(null);
    setStatusMessage(null);
    setForm({
      name: vendor.name,
      category: vendor.category,
      contactPerson: vendor.contactPerson ?? "",
      phone: vendor.phone ?? "",
      email: vendor.email ?? "",
      address: vendor.address ?? "",
      website: vendor.website ?? "",
      totalAgreedCostRupees: formatPaiseForInput(vendor.totalAgreedCostPaise),
      eventIds: [...vendor.eventIds],
      notes: vendor.notes ?? "",
    });
    setFormOpen(true);
  }

  function toggleEventSelection(eventId: string) {
    setForm((prev) => {
      const exists = prev.eventIds.includes(eventId);
      return {
        ...prev,
        eventIds: exists
          ? prev.eventIds.filter((id) => id !== eventId)
          : [...prev.eventIds, eventId],
      };
    });
  }

  const archivedOptionsForEdit = editingVendor
    ? editingVendor.events.filter(
        (ev) => ev.archivedAt !== null && !activeEvents.some((active) => active.id === ev.id),
      )
    : [];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setStatusMessage(null);

    if (!form.name.trim()) {
      setFieldErrors({ name: "Vendor name is required" });
      return;
    }
    if (!form.category) {
      setFieldErrors({ category: "Select a vendor category" });
      return;
    }

    const parsedCost = parseRupeesToPaise(form.totalAgreedCostRupees);
    if (!parsedCost.ok) {
      setFieldErrors({ totalAgreedCostPaise: parsedCost.error });
      return;
    }

    const body = {
      name: form.name.trim(),
      category: form.category,
      contactPerson: form.contactPerson,
      phone: form.phone,
      email: form.email,
      address: form.address,
      website: form.website,
      totalAgreedCostPaise: parsedCost.value,
      eventIds: form.eventIds,
      notes: form.notes,
      ...(editingVendor ? { expectedUpdatedAt: editingVendor.updatedAt } : {}),
    };

    setSubmitting(true);
    try {
      const response = await fetch(
        editingVendor ? `/api/vendors/${editingVendor.id}` : "/api/vendors",
        {
          method: editingVendor ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(payload?.error?.message ?? "Unable to save vendor.");
        return;
      }

      const payload = (await response.json()) as { data: VendorSummary };
      setFormOpen(false);
      setEditingVendor(null);
      setStatusMessage(
        editingVendor ? `Updated "${payload.data.name}".` : `Added "${payload.data.name}".`,
      );
      await fetchVendors(filters, editingVendor ? pagination.page : 1);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleArchive(vendor: VendorSummary) {
    setArchivingId(vendor.id);
    setFormError(null);
    setStatusMessage(null);
    try {
      const response = await fetch(`/api/vendors/${vendor.id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to archive vendor.");
        return;
      }
      setConfirmArchiveId(null);
      setStatusMessage(`Archived "${vendor.name}".`);
      await fetchVendors(filters, pagination.page);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setArchivingId(null);
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void fetchVendors({ ...filters, search: searchDraft }, 1);
  }

  async function handleDiscoverSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDiscoverLoading(true);
    setFormError(null);
    setStatusMessage(null);
    try {
      const params = new URLSearchParams({ category: discoverCategory });
      if (discoverQuery.trim()) params.set("query", discoverQuery.trim());
      if (discoverLocation.trim()) params.set("location", discoverLocation.trim());
      const response = await fetch(`/api/vendors/discover?${params.toString()}`);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to search vendors right now.");
        return;
      }
      const payload = (await response.json()) as {
        data: { results: DiscoveredResult[]; locationUsed: string | null };
      };
      setDiscoverResults(payload.data.results);
      setDiscoverLocationUsed(payload.data.locationUsed);
      setDiscoverHasSearched(true);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setDiscoverLoading(false);
    }
  }

  async function handleSaveDiscovered(place: DiscoveredResult) {
    setSavingPlaceId(place.externalPlaceId);
    setFormError(null);
    setStatusMessage(null);
    try {
      const response = await fetch("/api/vendors/from-place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          externalPlaceId: place.externalPlaceId,
          category: discoverCategory,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to save vendor.");
        if (response.status === 409) {
          setDiscoverResults((prev) =>
            prev.map((item) =>
              item.externalPlaceId === place.externalPlaceId
                ? { ...item, alreadySaved: true }
                : item,
            ),
          );
        }
        return;
      }
      const payload = (await response.json()) as { data: VendorSummary };
      setDiscoverResults((prev) =>
        prev.map((item) =>
          item.externalPlaceId === place.externalPlaceId
            ? { ...item, alreadySaved: true }
            : item,
        ),
      );
      setStatusMessage(`Added "${payload.data.name}" to My Vendors.`);
      await fetchVendors(filters, 1);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setSavingPlaceId(null);
    }
  }

  return (
    <div className="flex flex-col gap-xl">
      <div className="flex flex-wrap items-start justify-between gap-base border-b border-outline pb-lg">
        <div>
          <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
            Vendors
          </p>
          <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
            Vendors
          </h1>
          <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
            Manage booked vendors and discover local wedding services near your celebration.
          </p>
        </div>

        <div className="flex flex-wrap gap-sm">
          {activeTab === "directory" ? (
            <>
              <Button
                variant="outline"
                size="sm"
                isLoading={loadingList}
                onClick={() =>
                  void fetchVendors({ ...filters, includeArchived: !filters.includeArchived }, 1)
                }
              >
                {filters.includeArchived ? "Hide Archived" : "Show Archived"}
              </Button>
              <Button onClick={openCreate}>Add Vendor</Button>
            </>
          ) : null}
        </div>
      </div>

      {/* View tabs */}
      <div role="tablist" aria-label="Vendor views" className="flex gap-xs border-b border-outline">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "directory"}
          onClick={() => {
            setActiveTab("directory");
            setFormError(null);
          }}
          className={`min-h-[44px] cursor-pointer border-b-2 px-base text-sm font-medium transition-colors duration-[120ms] ease-out ${
            activeTab === "directory"
              ? "border-primary text-primary"
              : "border-transparent text-on-surface-secondary hover:text-on-surface"
          }`}
        >
          My Vendors
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "discover"}
          onClick={() => {
            setActiveTab("discover");
            setFormError(null);
            setFormOpen(false);
          }}
          className={`min-h-[44px] cursor-pointer border-b-2 px-base text-sm font-medium transition-colors duration-[120ms] ease-out ${
            activeTab === "discover"
              ? "border-primary text-primary"
              : "border-transparent text-on-surface-secondary hover:text-on-surface"
          }`}
        >
          Discover Vendors
        </button>
      </div>

      {activeTab === "discover" ? (
        <section className="flex flex-col gap-lg">
          <form
            onSubmit={handleDiscoverSearch}
            className="grid grid-cols-1 gap-base rounded-md border border-outline bg-surface-elevated p-base md:grid-cols-12 md:items-end"
          >
            <SelectField
              label="Category"
              name="discoverCategory"
              options={CATEGORY_OPTIONS}
              wrapperClassName="md:col-span-3"
              value={discoverCategory}
              onChange={(event) => setDiscoverCategory(event.target.value as VendorCategory)}
            />
            <InputField
              label="Keyword (optional)"
              type="search"
              placeholder="e.g. banquet, florist"
              wrapperClassName="md:col-span-4"
              value={discoverQuery}
              onChange={(event) => setDiscoverQuery(event.target.value)}
            />
            <InputField
              label="City or location"
              type="text"
              placeholder="Udaipur"
              wrapperClassName="md:col-span-3"
              value={discoverLocation}
              onChange={(event) => setDiscoverLocation(event.target.value)}
            />
            <Button
              type="submit"
              isLoading={discoverLoading}
              className="md:col-span-2"
            >
              Search
            </Button>
          </form>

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

          {!discoverHasSearched ? (
            <EmptyState
              title="Discover local vendors"
              description="Search OpenStreetMap listings by category and city to quickly add venues, caterers, and services to your directory."
            />
          ) : discoverResults.length === 0 ? (
            <EmptyState
              title="No matching places found"
              description="Try a broader keyword or nearby city name, or add the vendor manually in My Vendors."
            />
          ) : (
            <div className="flex flex-col gap-base">
              <div className="flex flex-wrap items-center justify-between gap-sm text-[13px] text-on-surface-secondary">
                <span>
                  Showing {discoverResults.length}{" "}
                  {discoverResults.length === 1 ? "result" : "results"}
                  {discoverLocationUsed ? ` near ${discoverLocationUsed}` : ""}
                </span>
                <span>Data © OpenStreetMap contributors</span>
              </div>
              <div className="grid grid-cols-1 gap-base md:grid-cols-2">
                {discoverResults.map((place) => (
                  <article
                    key={place.externalPlaceId}
                    className="flex flex-col justify-between gap-base rounded-md border border-outline bg-surface-elevated p-lg"
                  >
                    <div className="flex flex-col gap-xs">
                      <div className="flex flex-wrap items-start justify-between gap-sm">
                        <h3 className="text-base font-semibold leading-6 text-on-surface">
                          {place.name}
                        </h3>
                        <Badge variant="primary">{CATEGORY_LABELS[discoverCategory]}</Badge>
                      </div>
                      {place.address ? (
                        <p className="text-sm leading-[22px] text-on-surface-secondary">
                          {place.address}
                        </p>
                      ) : null}
                      {place.phone ? (
                        <p className="text-[13px] tabular-nums text-on-surface-secondary">
                          Phone: {place.phone}
                        </p>
                      ) : null}
                      {place.website ? (
                        <a
                          href={place.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-fit text-[13px] font-medium text-primary hover:underline"
                        >
                          Visit Website
                        </a>
                      ) : null}
                    </div>
                    <div className="border-t border-outline pt-sm">
                      {place.alreadySaved ? (
                        <Badge variant="success" dot>
                          Saved in My Vendors
                        </Badge>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          isLoading={savingPlaceId === place.externalPlaceId}
                          onClick={() => void handleSaveDiscovered(place)}
                        >
                          Add to My Vendors
                        </Button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      ) : (
        <>

      {/* Search & filters */}
      <div className="grid grid-cols-1 gap-base rounded-md border border-outline bg-surface-elevated p-base md:grid-cols-12 md:items-end">
        <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-end gap-sm md:col-span-7">
          <InputField
            label="Search vendors"
            type="search"
            placeholder="Name, contact, or email"
            wrapperClassName="min-w-[180px] flex-1"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
          <Button type="submit" variant="outline" isLoading={loadingList} className="shrink-0">
            Search
          </Button>
        </form>

        <SelectField
          label="Category"
          placeholder="All categories"
          options={CATEGORY_OPTIONS}
          wrapperClassName="md:col-span-5"
          value={filters.category}
          onChange={(event) =>
            void fetchVendors(
              { ...filters, category: event.target.value as VendorCategory | "" },
              1,
            )
          }
        />
      </div>

      {hasActiveFilters() ? (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearchDraft("");
              void fetchVendors({ ...EMPTY_FILTERS, includeArchived: filters.includeArchived }, 1);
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

      {formOpen ? (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-lg rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl"
        >
          <div className="flex items-center justify-between gap-base">
            <h2 className="text-base font-semibold leading-6 text-on-surface">
              {editingVendor ? `Edit ${editingVendor.name}` : "Add Wedding Vendor"}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFormOpen(false);
                setEditingVendor(null);
                setFieldErrors({});
              }}
            >
              Cancel
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              label="Vendor name"
              name="name"
              placeholder="Royal Heritage Decor"
              required
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              error={fieldErrors.name}
            />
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
                  category: event.target.value as VendorCategory | "",
                }))
              }
              error={fieldErrors.category}
            />
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              label="Contact person (optional)"
              name="contactPerson"
              placeholder="Rohit Sharma"
              value={form.contactPerson}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, contactPerson: event.target.value }))
              }
              error={fieldErrors.contactPerson}
            />
            <InputField
              label="Agreed cost in INR (optional)"
              name="totalAgreedCostRupees"
              type="text"
              inputMode="decimal"
              placeholder="200000"
              hint="Stored safely in paise for exact totals."
              value={form.totalAgreedCostRupees}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, totalAgreedCostRupees: event.target.value }))
              }
              error={fieldErrors.totalAgreedCostPaise}
            />
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              label="Phone number (optional)"
              name="phone"
              type="tel"
              placeholder="+91 98765 43210"
              value={form.phone}
              onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))}
              error={fieldErrors.phone}
            />
            <InputField
              label="Email address (optional)"
              name="email"
              type="email"
              placeholder="hello@vendor.example"
              value={form.email}
              onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
              error={fieldErrors.email}
            />
          </div>

          <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
            <InputField
              label="Address (optional)"
              name="address"
              placeholder="Old City, Udaipur"
              value={form.address}
              onChange={(event) => setForm((prev) => ({ ...prev, address: event.target.value }))}
              error={fieldErrors.address}
            />
            <InputField
              label="Website (optional)"
              name="website"
              type="url"
              placeholder="https://vendor.example"
              value={form.website}
              onChange={(event) => setForm((prev) => ({ ...prev, website: event.target.value }))}
              error={fieldErrors.website}
            />
          </div>

          <fieldset className="flex flex-col gap-sm">
            <legend className="text-xs font-medium leading-4 tracking-[0.015em] text-on-surface">
              Assigned events (optional)
            </legend>
            {activeEvents.length === 0 && archivedOptionsForEdit.length === 0 ? (
              <p className="text-[13px] text-on-surface-secondary">
                No active events yet. You can assign this vendor to ceremonies later.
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
                      checked={form.eventIds.includes(ev.id)}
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
                      checked={form.eventIds.includes(ev.id)}
                      onChange={() => toggleEventSelection(ev.id)}
                      className="h-4 w-4 rounded-sm border-outline-strong text-primary focus:ring-primary"
                    />
                    <span>{ev.name} (archived)</span>
                  </label>
                ))}
              </div>
            )}
            {fieldErrors.eventIds ? (
              <p role="alert" className="text-[13px] text-error">
                {fieldErrors.eventIds}
              </p>
            ) : null}
          </fieldset>

          <TextAreaField
            label="Notes (optional)"
            name="notes"
            rows={2}
            placeholder="Deliverables, payment terms, or arrival notes."
            value={form.notes}
            onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
            error={fieldErrors.notes}
          />

          <div className="flex justify-end border-t border-outline pt-base">
            <Button type="submit" isLoading={submitting}>
              {submitting ? "Saving Vendor..." : editingVendor ? "Save Vendor Changes" : "Save Vendor"}
            </Button>
          </div>
        </form>
      ) : null}

      {vendors.length === 0 ? (
        <EmptyState
          title={hasActiveFilters() ? "No matching vendors" : "No vendors added yet"}
          description={
            hasActiveFilters()
              ? "Try another search query or clear filters to see all vendors."
              : "Add your booked venues, caterers, photographers, and decorators to track contacts and costs."
          }
          action={
            hasActiveFilters() ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearchDraft("");
                  void fetchVendors(
                    { ...EMPTY_FILTERS, includeArchived: filters.includeArchived },
                    1,
                  );
                }}
              >
                Clear Filters
              </Button>
            ) : (
              <Button onClick={openCreate}>Add First Vendor</Button>
            )
          }
        />
      ) : (
        <>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Vendor</TableHeaderCell>
                <TableHeaderCell>Category</TableHeaderCell>
                <TableHeaderCell>Contact</TableHeaderCell>
                <TableHeaderCell align="right">Agreed Cost</TableHeaderCell>
                <TableHeaderCell>Events</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {vendors.map((vendor) => {
                const isArchived = vendor.archivedAt !== null;
                return (
                  <TableRow key={vendor.id} className={isArchived ? "opacity-75" : undefined}>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-xs">
                        <span className="font-medium">{vendor.name}</span>
                        {isArchived ? <Badge variant="neutral">Archived</Badge> : null}
                      </div>
                      {vendor.website ? (
                        <a
                          href={vendor.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[12px] text-primary hover:underline"
                        >
                          Visit Website
                        </a>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Badge variant="primary">{CATEGORY_LABELS[vendor.category]}</Badge>
                    </TableCell>
                    <TableCell className="text-on-surface-secondary">
                      {vendor.contactPerson ? <p>{vendor.contactPerson}</p> : null}
                      {vendor.phone ? <p className="text-[12px] tabular-nums">{vendor.phone}</p> : null}
                      {vendor.email ? <p className="text-[12px]">{vendor.email}</p> : null}
                      {!vendor.contactPerson && !vendor.phone && !vendor.email ? "—" : null}
                    </TableCell>
                    <TableCell align="right" numeric>
                      {vendor.totalAgreedCostPaise !== null
                        ? formatINR(vendor.totalAgreedCostPaise)
                        : "—"}
                    </TableCell>
                    <TableCell className="text-on-surface-secondary">
                      {vendor.events.length > 0
                        ? vendor.events
                            .map((ev) => (ev.archivedAt ? `${ev.name} (archived)` : ev.name))
                            .join(", ")
                        : "All / General"}
                    </TableCell>
                    <TableCell align="right">
                      {isArchived ? (
                        <span className="text-[12px] text-on-surface-secondary">Read-only</span>
                      ) : confirmArchiveId === vendor.id ? (
                        <div className="flex flex-wrap justify-end gap-xs">
                          <span className="self-center text-[12px] text-on-surface-secondary">
                            Preserves expense history.
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmArchiveId(null)}
                          >
                            Keep Vendor
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            isLoading={archivingId === vendor.id}
                            onClick={() => void handleArchive(vendor)}
                          >
                            Confirm Archive
                          </Button>
                        </div>
                      ) : (
                        <div className="flex justify-end gap-xs">
                          <Button variant="outline" size="sm" onClick={() => openEdit(vendor)}>
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmArchiveId(vendor.id)}
                          >
                            Archive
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
                Page {pagination.page} of {pagination.totalPages} · {pagination.total} vendors
              </p>
              <div className="flex gap-sm">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1 || loadingList}
                  onClick={() => void fetchVendors(filters, pagination.page - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages || loadingList}
                  onClick={() => void fetchVendors(filters, pagination.page + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
        </>
      )}
    </div>
  );
}
