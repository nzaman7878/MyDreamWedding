"use client";

import { useState, type FormEvent } from "react";
import { Badge, Button, InputField, TextAreaField } from "@/components/ui";
import type { PublicWeddingWebsiteData, WebsiteSettingsData } from "@/modules/website/service";
import type { WeddingTheme } from "@/modules/wedding/models";
import { CoverImageUploader } from "./cover-image-uploader";
import { PublicWebsiteView } from "./public-website-view";

const THEME_OPTIONS: ReadonlyArray<{
  value: WeddingTheme;
  label: string;
  description: string;
}> = [
  {
    value: "CLASSIC",
    label: "Classic",
    description: "Centered serif layout with champagne gold dividers and framed schedule cards.",
  },
  {
    value: "MINIMAL",
    label: "Minimal",
    description: "Airy asymmetric editorial grid with crisp hairline borders and calm spacing.",
  },
  {
    value: "MODERN",
    label: "Modern",
    description: "Deep forest green split hero banner with two-column event schedule cards.",
  },
];

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

export interface WebsiteSettingsManagerProps {
  initialSettings: WebsiteSettingsData;
  initialPreview: PublicWeddingWebsiteData;
}

export function WebsiteSettingsManager({
  initialSettings,
  initialPreview,
}: WebsiteSettingsManagerProps) {
  const [settings, setSettings] = useState<WebsiteSettingsData>(initialSettings);
  const [theme, setTheme] = useState<WeddingTheme>(initialSettings.theme);
  const [welcomeMessage, setWelcomeMessage] = useState(initialSettings.welcomeMessage ?? "");
  const [isPublished, setIsPublished] = useState(initialSettings.isPublished);
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(initialPreview.coverImageUrl);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFallback, setCopyFallback] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [previewOpen, setPreviewOpen] = useState(false);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    setFormError(null);
    setFieldErrors({});
    try {
      const response = await fetch("/api/wedding/website", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          theme,
          welcomeMessage,
          isPublished,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) setFieldErrors(payload.error.details);
        setFormError(payload?.error?.message ?? "Unable to save website settings.");
        return;
      }
      const payload = (await response.json()) as { data: WebsiteSettingsData };
      setSettings(payload.data);
      setTheme(payload.data.theme);
      setWelcomeMessage(payload.data.welcomeMessage ?? "");
      setIsPublished(payload.data.isPublished);
      setStatusMessage(
        payload.data.isPublished
          ? "Website settings saved and published."
          : "Website settings saved as unpublished draft.",
      );
    } catch {
      setFormError("Unable to reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyUrl() {
    setCopyFallback(null);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(settings.publicUrl);
      setCopied(true);
    } catch {
      setCopied(false);
      setCopyFallback("Select the public URL above to copy it manually.");
    }
  }

  const livePreviewData: PublicWeddingWebsiteData = {
    ...initialPreview,
    theme,
    welcomeMessage: welcomeMessage.trim() || null,
    coverImageUrl,
  };

  return (
    <div className="flex flex-col gap-xl">
      <div className="flex flex-wrap items-start justify-between gap-base border-b border-outline pb-lg">
        <div>
          <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
            Wedding Website
          </p>
          <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
            Website &amp; Theme
          </h1>
          <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
            Choose an editorial theme, customize your welcome message, and control publishing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-sm">
          <Badge variant={settings.isPublished ? "success" : "neutral"} dot>
            {settings.isPublished ? "Published" : "Unpublished"}
          </Badge>
          <Button variant="outline" onClick={() => setPreviewOpen((prev) => !prev)}>
            {previewOpen ? "Hide Preview" : "Preview Website"}
          </Button>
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

      <section className="flex flex-col gap-base rounded-md border border-outline bg-surface-elevated p-lg">
        <div className="flex flex-wrap items-start gap-sm">
          <InputField
            label="Stable public website URL"
            name="publicUrl"
            type="text"
            readOnly
            wrapperClassName="min-w-[200px] flex-1"
            value={settings.publicUrl}
            hint="System-managed address — stays the same even if names or dates change."
            onFocus={(event) => event.currentTarget.select()}
          />
          <Button
            variant="outline"
            onClick={() => void handleCopyUrl()}
            className="shrink-0 sm:mt-[20px]"
          >
            {copied ? "Link Copied" : "Copy Link"}
          </Button>
          {settings.isPublished ? (
            <a
              href={settings.publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover sm:mt-[20px]"
            >
              Open Live Site
            </a>
          ) : null}
        </div>
        {copyFallback ? (
          <p role="alert" className="text-[13px] text-on-warning-subtle">
            {copyFallback}
          </p>
        ) : null}
        <div className="border-t border-outline pt-base">
          <CoverImageUploader
            targetType="WEDDING"
            label="Wedding cover image"
            currentImageUrl={coverImageUrl}
            onUploaded={(newUrl) => setCoverImageUrl(newUrl)}
          />
        </div>
      </section>

      <form
        onSubmit={handleSave}
        noValidate
        className="flex flex-col gap-xl rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl"
      >
        <fieldset className="flex flex-col gap-base">
          <legend className="text-sm font-semibold text-on-surface">Choose a theme</legend>
          <div className="grid grid-cols-1 gap-base md:grid-cols-3">
            {THEME_OPTIONS.map((option) => {
              const selected = theme === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setTheme(option.value)}
                  className={`flex min-h-[44px] cursor-pointer flex-col items-start gap-xs rounded-md border p-base text-left transition-colors duration-[120ms] ease-out ${
                    selected
                      ? "border-primary bg-primary-subtle"
                      : "border-outline bg-surface hover:border-outline-strong"
                  }`}
                >
                  <span className="font-editorial text-2xl font-medium text-on-surface">
                    {option.label}
                  </span>
                  <span className="text-[13px] leading-5 text-on-surface-secondary">
                    {option.description}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <TextAreaField
          label="Welcome message (optional)"
          name="welcomeMessage"
          rows={3}
          placeholder="We are thrilled to celebrate with our closest family and friends in Udaipur."
          value={welcomeMessage}
          onChange={(event) => setWelcomeMessage(event.target.value)}
          error={fieldErrors.welcomeMessage}
        />

        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-base rounded-md border border-outline bg-surface px-base py-md">
          <div>
            <p className="text-sm font-semibold text-on-surface">Publish wedding website</p>
            <p className="text-[13px] text-on-surface-secondary">
              When unpublished, your public link returns unavailable so guests cannot view drafts.
            </p>
          </div>
          <input
            type="checkbox"
            checked={isPublished}
            onChange={(event) => setIsPublished(event.target.checked)}
            className="h-5 w-5 rounded-sm border-outline-strong text-primary focus:ring-primary"
          />
        </label>

        <div className="flex justify-end border-t border-outline pt-base">
          <Button type="submit" isLoading={saving}>
            {saving ? "Saving Website..." : "Save Website Settings"}
          </Button>
        </div>
      </form>

      {previewOpen ? (
        <section
          aria-label="Website live preview"
          className="overflow-hidden rounded-md border border-outline bg-surface-elevated"
        >
          <div className="flex items-center justify-between gap-base border-b border-outline bg-surface px-base py-sm">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-on-surface-secondary">
              Live Preview ({theme})
            </span>
            <Button variant="ghost" size="sm" onClick={() => setPreviewOpen(false)}>
              Close Preview
            </Button>
          </div>
          <PublicWebsiteView website={livePreviewData} />
        </section>
      ) : null}
    </div>
  );
}
