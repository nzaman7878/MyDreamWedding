import { useState } from "react";
import type { EmailBatchProgress, EnqueueEmailBatchResult } from "@/modules/email-jobs/service";

interface ActiveBatchState {
  label: string;
  batchId: string;
  progress: EmailBatchProgress | null;
  skippedMissingEmail: number;
  skippedIneligible: number;
  skippedDuplicate: number;
}

type ErrorPayload = { error?: { message?: string } };

export function useCampaigns(
  setFormError: (message: string | null) => void,
  setStatusMessage: (message: string | null) => void,
) {
  const [campaignBusyKey, setCampaignBusyKey] = useState<string | null>(null);
  const [activeBatch, setActiveBatch] = useState<ActiveBatchState | null>(null);
  const [batchRefreshing, setBatchRefreshing] = useState(false);
  const [batchRetrying, setBatchRetrying] = useState(false);

  async function refreshBatchProgress(batchId: string) {
    setBatchRefreshing(true);
    try {
      const response = await fetch(`/api/email-batches/${encodeURIComponent(batchId)}`);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to load email batch progress.");
        return;
      }
      const payload = (await response.json()) as { data: EmailBatchProgress };
      setActiveBatch((prev) =>
        prev && prev.batchId === batchId ? { ...prev, progress: payload.data } : prev,
      );
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setBatchRefreshing(false);
    }
  }

  async function enqueueEmailCampaign(params: {
    busyKey: string;
    label: string;
    url: string;
    body?: Record<string, unknown>;
  }) {
    setCampaignBusyKey(params.busyKey);
    setFormError(null);
    setStatusMessage(null);
    try {
      const response = await fetch(params.url, {
        method: "POST",
        headers: params.body ? { "Content-Type": "application/json" } : undefined,
        body: params.body ? JSON.stringify(params.body) : undefined,
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to queue emails.");
        return;
      }
      const payload = (await response.json()) as { data: EnqueueEmailBatchResult };
      const { batchId, jobsCreated, skippedMissingEmail, skippedIneligible, skippedDuplicate } =
        payload.data;

      if (jobsCreated === 0 || !batchId) {
        const reasons: string[] = [];
        if (skippedDuplicate > 0) reasons.push(`${skippedDuplicate} already queued`);
        if (skippedMissingEmail > 0) reasons.push(`${skippedMissingEmail} missing email`);
        if (skippedIneligible > 0) reasons.push(`${skippedIneligible} ineligible`);
        setStatusMessage(
          reasons.length > 0
            ? `No new emails queued (${reasons.join(", ")}).`
            : "No eligible guests found to email.",
        );
        return;
      }

      setActiveBatch({
        label: params.label,
        batchId,
        progress: null,
        skippedMissingEmail,
        skippedIneligible,
        skippedDuplicate,
      });
      setStatusMessage(
        `Queued ${jobsCreated} ${jobsCreated === 1 ? "email" : "emails"} for delivery.`,
      );
      await refreshBatchProgress(batchId);
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setCampaignBusyKey(null);
    }
  }

  async function handleRetryFailedBatch() {
    if (!activeBatch) return;
    setBatchRetrying(true);
    setFormError(null);
    setStatusMessage(null);
    try {
      const response = await fetch(
        `/api/email-batches/${encodeURIComponent(activeBatch.batchId)}/retry-failed`,
        { method: "POST" },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to retry failed emails.");
        return;
      }
      const payload = (await response.json()) as {
        data: { retriedCount: number; batch: EmailBatchProgress };
      };
      setActiveBatch((prev) =>
        prev && prev.batchId === payload.data.batch.batchId
          ? { ...prev, progress: payload.data.batch }
          : prev,
      );
      setStatusMessage(
        `Queued ${payload.data.retriedCount} failed ${
          payload.data.retriedCount === 1 ? "email" : "emails"
        } for retry.`,
      );
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setBatchRetrying(false);
    }
  }

  return {
    campaignBusyKey, activeBatch, setActiveBatch, batchRefreshing, batchRetrying,
    refreshBatchProgress, enqueueEmailCampaign, handleRetryFailedBatch,
  };
}
