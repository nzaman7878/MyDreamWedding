"use client";

import { useState, type FormEvent } from "react";
import { Badge, Button, InputField } from "@/components/ui";
import type { LivestreamSettingsData } from "@/modules/livestream/service";
import { parseYouTubeUrl } from "@/modules/livestream/youtube";

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

export interface LivestreamSettingsManagerProps {
  initialSettings: LivestreamSettingsData;
}

export function LivestreamSettingsManager({
  initialSettings,
}: LivestreamSettingsManagerProps) {
  const [settings, setSettings] = useState<LivestreamSettingsData>(initialSettings);
  const [youtubeUrl, setYoutubeUrl] = useState(initialSettings.youtubeUrl ?? "");
  const [isEnabled, setIsEnabled] = useState(initialSettings.isEnabled);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const parsedDraft = youtubeUrl.trim() ? parseYouTubeUrl(youtubeUrl) : null;

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setFormError(null);
    setFieldErrors({});

    if (youtubeUrl.trim() && !parsedDraft) {
      setFieldErrors({
        youtubeUrl: "Enter a valid YouTube link (youtube.com/watch?v=..., /live/..., or youtu.be/...)",
      });
      return;
    }
    if (isEnabled && !youtubeUrl.trim()) {
      setFieldErrors({ youtubeUrl: "Add a YouTube link before enabling the livestream." });
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/wedding/livestream", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          youtubeUrl: youtubeUrl.trim() || null,
          isEnabled,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) setFieldErrors(payload.error.details);
        setFormError(payload?.error?.message ?? "Unable to save livestream settings.");
        return;
      }
      const payload = (await response.json()) as { data: LivestreamSettingsData };
      setSettings(payload.data);
      setYoutubeUrl(payload.data.youtubeUrl ?? "");
      setIsEnabled(payload.data.isEnabled);
      setStatusMessage(
        payload.data.isEnabled
          ? "Livestream enabled on your published wedding website."
          : "Livestream settings saved (currently hidden from guests).",
      );
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    setRemoving(true);
    setStatusMessage(null);
    setFormError(null);
    setFieldErrors({});
    try {
      const response = await fetch("/api/wedding/livestream", { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setFormError(payload?.error?.message ?? "Unable to remove livestream.");
        return;
      }
      setSettings({ youtubeUrl: null, embedUrl: null, isEnabled: false });
      setYoutubeUrl("");
      setIsEnabled(false);
      setStatusMessage("Livestream removed.");
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="flex flex-col gap-xl">
      <div className="flex flex-wrap items-start justify-between gap-base border-b border-outline pb-lg">
        <div>
          <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
            Livestream
          </p>
          <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
            YouTube Livestream
          </h1>
          <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
            Embed a YouTube Live broadcast safely on your published wedding website.
          </p>
        </div>

        <Badge variant={settings.isEnabled ? "success" : "neutral"} dot>
          {settings.isEnabled ? "Enabled" : "Disabled"}
        </Badge>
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

      <form
        onSubmit={handleSave}
        noValidate
        className="flex flex-col gap-lg rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl"
      >
        <InputField
          label="YouTube URL"
          name="youtubeUrl"
          type="url"
          placeholder="https://www.youtube.com/live/dQw4w9WgXcQ"
          hint="Supports youtube.com/watch?v=..., /live/..., /embed/..., and youtu.be/... links."
          value={youtubeUrl}
          onChange={(event) => {
            setYoutubeUrl(event.target.value);
            setFieldErrors({});
          }}
          error={fieldErrors.youtubeUrl}
        />

        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-base rounded-md border border-outline bg-surface px-base py-md">
          <div>
            <p className="text-sm font-semibold text-on-surface">Show livestream on published site</p>
            <p className="text-[13px] text-on-surface-secondary">
              Only visible when both this toggle and your wedding website are published.
            </p>
          </div>
          <input
            type="checkbox"
            checked={isEnabled}
            onChange={(event) => setIsEnabled(event.target.checked)}
            className="h-5 w-5 rounded-sm border-outline-strong text-primary focus:ring-primary"
          />
        </label>

        {parsedDraft ? (
          <div className="flex flex-col gap-xs">
            <p className="text-xs font-medium uppercase tracking-[0.1em] text-on-surface-secondary">
              Embed Preview (privacy-enhanced)
            </p>
            <div className="aspect-video w-full overflow-hidden rounded-md border border-outline bg-surface-muted">
              <iframe
                src={parsedDraft.embedUrl}
                title="YouTube livestream preview"
                className="h-full w-full"
                allowFullScreen
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation"
              />
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-sm border-t border-outline pt-base">
          {settings.youtubeUrl ? (
            <Button
              variant="ghost"
              size="sm"
              isLoading={removing}
              onClick={() => void handleRemove()}
            >
              Remove Livestream
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" isLoading={saving}>
            {saving ? "Saving Livestream..." : "Save Livestream Settings"}
          </Button>
        </div>
      </form>
    </div>
  );
}
