import type { PagePagination } from "@/server/http/response";
import { Button } from "./button";

export function ListPagination({ pagination, label, busy, onPage }: {
  pagination: PagePagination;
  label: string;
  busy: boolean;
  onPage: (page: number) => void;
}) {
  const { page, totalPages, total } = pagination;
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={`${label} pages`} className="flex flex-wrap items-center justify-between gap-base">
      <p className="text-[13px] tabular-nums text-on-surface-secondary">
        Page {page} of {totalPages} · {total} {label}
      </p>
      <div className="flex gap-sm">
        <Button variant="outline" size="sm" disabled={page <= 1 || busy} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button variant="outline" size="sm" disabled={page >= totalPages || busy} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}
