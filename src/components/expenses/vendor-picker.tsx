import { useState, type ComponentProps } from "react";
import { Button, InputField, SelectField } from "@/components/ui";
import type { PaginatedResponse } from "@/server/http/response";

type Vendor = { id: string; name: string; archivedAt?: string | null };

type Props = Omit<ComponentProps<typeof SelectField>, "options"> & {
  initial: Vendor[];
  pages: number;
  linked?: Vendor | null;
};

export function VendorPicker({ initial, pages, linked, ...field }: Props) {
  const [vendors, setVendors] = useState(initial);
  const [selected, setSelected] = useState(linked);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(pages);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function load(next: number, search: string) {
    setBusy(true);
    setError(false);
    try {
      const params = new URLSearchParams({ page: String(next), limit: "20", includeArchived: "false" });
      if (search) params.set("search", search);
      const response = await fetch(`/api/vendors?${params}`);
      if (!response.ok) throw new Error();
      const result: PaginatedResponse<Vendor> = await response.json();
      setVendors(result.data);
      setPage(result.pagination.page);
      setTotalPages(result.pagination.totalPages);
      setQuery(search);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const options = selected && selected.id === field.value && !vendors.some(v => v.id === selected.id)
    ? [selected, ...vendors] : vendors;
  return (
    <div className="flex min-w-0 flex-col gap-xs">
      <SelectField {...field} disabled={busy || field.disabled}
        options={options.map(v => ({ value: v.id, label: v.name + (v.archivedAt ? " (archived)" : "") }))}
        onChange={event => {
          setSelected(options.find(v => v.id === event.target.value));
          field.onChange?.(event);
        }} />
      {pages > 1 && (
        <details>
          <summary className="min-h-[44px] cursor-pointer py-sm text-sm">Find another vendor</summary>
          <InputField label="Search vendors" maxLength={120} value={draft}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (!busy) void load(1, draft.trim());
              }
            }} />
          <div className="mt-xs flex flex-wrap gap-xs">
            <Button type="button" size="sm" disabled={busy} onClick={() => void load(1, draft.trim())}>Search vendors</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy || page <= 1}
              onClick={() => void load(page - 1, query)}>Previous vendors</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy || page >= totalPages}
              onClick={() => void load(page + 1, query)}>Next vendors</Button>
          </div>
          <p role="status" className="text-sm">{error ? "Unable to load vendors. Try again." :
            busy ? "Loading vendors…" : totalPages ? `Choose above · Page ${page} of ${totalPages}` : "No matching vendors."}</p>
        </details>
      )}
    </div>
  );
}
