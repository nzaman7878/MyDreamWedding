import { useState } from "react";
import { Button } from "@/components/ui";
import type { Campaign } from "@/modules/email-jobs/service";
import type { PaginatedResponse } from "@/server/http/response";

export function CampaignHistory({ onSelect }: { onSelect: (id: string, label: string) => void }) {
  const [history, setHistory] = useState<PaginatedResponse<Campaign> | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function load(page: number) {
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/email-batches?page=${page}`);
      if (!response.ok) throw new Error();
      setHistory(await response.json());
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-sm">
      <Button variant="outline" isLoading={loading} aria-expanded={!!history}
        onClick={() => history ? setHistory(null) : void load(1)}>
        {history ? "Hide campaign history" : "View campaign history"}
      </Button>
      {failed && <p role="alert">Unable to load campaigns. Please try again.</p>}
      {history && !history.data.length && <p>No email campaigns yet.</p>}
      {history?.data.map((item) => {
        const label = (item.type === "GUEST_INVITATION" ? "Invitations" : "Reminders") +
          " · " + new Date(item.createdAt).toLocaleString("en-IN");
        return (
          <button type="button" key={item.batchId}
            className="min-h-[44px] text-left text-sm text-primary underline"
            onClick={() => { setHistory(null); onSelect(item.batchId, label); }}>
            {label} · {item.total} emails · {item.failed} failed
          </button>
        );
      })}
      {history && history.pagination.totalPages > 1 && (
        <div className="flex gap-sm">
          <Button disabled={loading || history.pagination.page === 1}
            onClick={() => void load(history.pagination.page - 1)}>Newer campaigns</Button>
          <Button disabled={loading || history.pagination.page >= history.pagination.totalPages}
            onClick={() => void load(history.pagination.page + 1)}>Older campaigns</Button>
        </div>
      )}
    </div>
  );
}
