"use client";

import { Monogram } from "@/components/ui/monogram";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card } from "@/components/ui";
import type { GallerySettingsData } from "@/modules/gallery/service";

export interface GalleryQrManagerProps {
  weddingTitle: string;
  couple?: { groomName: string; brideName: string };
  weddingDateLabel: string;
  cityLabel: string | null;
  initialSettings: GallerySettingsData;
}

interface ErrorPayload {
  error?: { message?: string };
}

export function GalleryQrManager({
  weddingTitle,
  couple,
  weddingDateLabel,
  cityLabel,
  initialSettings,
}: GalleryQrManagerProps) {
  const [settings, setSettings] = useState<GallerySettingsData>(initialSettings);
  const [isEnabled, setIsEnabled] = useState(initialSettings.isEnabled);
  const [guestUploadsEnabled, setGuestUploadsEnabled] = useState(
    initialSettings.guestUploadsEnabled,
  );
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [qrVersion, setQrVersion] = useState(0);
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const hasChanges =
    isEnabled !== settings.isEnabled ||
    guestUploadsEnabled !== settings.guestUploadsEnabled;

  function handleToggleEnabled(checked: boolean) {
    setIsEnabled(checked);
    if (!checked) {
      setGuestUploadsEnabled(false);
    }
    setStatusMessage(null);
    setErrorMessage(null);
  }

  async function handleSaveSettings() {
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/wedding/gallery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isEnabled, guestUploadsEnabled }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setErrorMessage(payload?.error?.message ?? "Unable to save gallery settings.");
        return;
      }
      const { data } = (await response.json()) as { data: GallerySettingsData };
      setSettings(data);
      setIsEnabled(data.isEnabled);
      setGuestUploadsEnabled(data.guestUploadsEnabled);
      setStatusMessage("Gallery access settings updated.");
    } catch {
      setErrorMessage("Unable to reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRotateLink() {
    setRotating(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/wedding/gallery", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rotateToken: true }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        setErrorMessage(payload?.error?.message ?? "Unable to rotate the gallery link.");
        return;
      }
      const { data } = (await response.json()) as { data: GallerySettingsData };
      setSettings(data);
      setQrVersion((v) => v + 1);
      setConfirmRotate(false);
      setStatusMessage("A new gallery link and QR code have been issued. Previous QR prints are now inactive.");
    } catch {
      setErrorMessage("Unable to reach the server. Please try again.");
    } finally {
      setRotating(false);
    }
  }

  async function handleCopyLink() {
    setErrorMessage(null);
    try {
      await navigator.clipboard.writeText(settings.galleryUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage("Copy failed. Select and copy the link manually.");
    }
  }

  const qrPreviewSrc = `/api/wedding/gallery/qr?format=svg&inline=1&v=${qrVersion}`;

  return (
    <div className="flex flex-col gap-xl">
      <div className="flex flex-wrap items-start justify-between gap-base border-b border-outline pb-lg print:hidden">
        <div>
          <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
            Memories
          </p>
          <h1 className="font-editorial text-[32px] font-medium leading-[44px] text-on-surface md:text-[38px] md:leading-[50px]">
            Guest Gallery &amp; QR Card
          </h1>
          <p className="mt-sm text-sm leading-[22px] text-on-surface-secondary">
            Share a private link or print a table QR code so guests can view and contribute ceremony photos without creating an account.
          </p>
        </div>
        <Link
          href="/app/photos"
          className="inline-flex min-h-[44px] items-center justify-center rounded-sm border border-outline-strong bg-surface-elevated px-base py-sm text-sm font-medium text-on-surface transition-colors duration-[120ms] ease-out hover:border-primary hover:text-primary"
        >
          Back to Photo Albums
        </Link>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-sm leading-[22px] text-on-error-subtle print:hidden"
        >
          {errorMessage}
        </div>
      ) : null}

      {statusMessage ? (
        <div
          role="status"
          className="rounded-sm border border-success/30 bg-success-subtle px-md py-sm text-sm leading-[22px] text-on-success-subtle print:hidden"
        >
          {statusMessage}
        </div>
      ) : null}

      <div className="grid gap-xl lg:grid-cols-[1.1fr_0.9fr]">
        {/* Access Settings & Share Link */}
        <div className="flex flex-col gap-lg print:hidden">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-sm border-b border-outline pb-base">
              <div>
                <h2 className="text-base font-semibold text-on-surface">Gallery Access</h2>
                <p className="mt-0.5 text-sm text-on-surface-secondary">
                  Control whether guests can open the shared gallery link and upload photos.
                </p>
              </div>
              <Badge variant={settings.isEnabled ? "success" : "neutral"}>
                {settings.isEnabled ? "Active" : "Disabled"}
              </Badge>
            </div>

            <div className="mt-base flex flex-col gap-base">
              <label className="flex min-h-[44px] cursor-pointer items-start gap-md rounded-sm border border-outline p-base">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(event) => handleToggleEnabled(event.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#243D32]"
                />
                <span>
                  <span className="block text-sm font-medium text-on-surface">
                    Enable guest gallery viewing
                  </span>
                  <span className="block text-[13px] leading-5 text-on-surface-secondary">
                    Anyone with the private link or QR code can browse ceremony albums.
                  </span>
                </span>
              </label>

              <label
                className={`flex min-h-[44px] items-start gap-md rounded-sm border border-outline p-base ${
                  isEnabled ? "cursor-pointer" : "cursor-not-allowed opacity-60"
                }`}
              >
                <input
                  type="checkbox"
                  checked={guestUploadsEnabled}
                  disabled={!isEnabled}
                  onChange={(event) => {
                    setGuestUploadsEnabled(event.target.checked);
                    setStatusMessage(null);
                    setErrorMessage(null);
                  }}
                  className="mt-1 h-4 w-4 accent-[#243D32]"
                />
                <span>
                  <span className="block text-sm font-medium text-on-surface">
                    Allow guest photo uploads
                  </span>
                  <span className="block text-[13px] leading-5 text-on-surface-secondary">
                    Guests can add JPEG, PNG, or WebP photos directly to your private albums.
                  </span>
                </span>
              </label>

              <div className="flex flex-wrap justify-end gap-sm pt-xs">
                <Button
                  isLoading={saving}
                  disabled={!hasChanges}
                  onClick={() => void handleSaveSettings()}
                >
                  Save Gallery Settings
                </Button>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="text-base font-semibold text-on-surface">Stable Share Link</h2>
            <p className="mt-0.5 text-sm text-on-surface-secondary">
              This link stays consistent across restarts and repeated QR exports. Never post it publicly if you want to restrict guest access.
            </p>
            <div className="mt-base flex flex-wrap items-center gap-sm">
              <input
                type="text"
                readOnly
                aria-label="Private gallery share link"
                value={settings.galleryUrl}
                className="min-h-[44px] min-w-[200px] flex-1 rounded-sm border border-outline bg-surface px-md text-sm tabular-nums text-on-surface"
              />
              <Button variant="outline" onClick={() => void handleCopyLink()}>
                {copied ? "Copied Link" : "Copy Link"}
              </Button>
            </div>

            <div className="mt-lg border-t border-outline pt-base">
              {!confirmRotate ? (
                <div className="flex flex-wrap items-center justify-between gap-sm">
                  <p className="text-[13px] text-on-surface-secondary">
                    Lost or shared the link too widely? Issue a new link to revoke the old one.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-error/40 text-error hover:border-error hover:bg-error-subtle hover:text-on-error-subtle"
                    onClick={() => {
                      setConfirmRotate(true);
                      setErrorMessage(null);
                      setStatusMessage(null);
                    }}
                  >
                    Rotate Share Link
                  </Button>
                </div>
              ) : (
                <div
                  role="region"
                  aria-label="Confirm link rotation"
                  className="flex flex-wrap items-center justify-between gap-sm rounded-sm border border-error/30 bg-error-subtle p-base"
                >
                  <p className="min-w-[200px] flex-1 text-sm text-on-error-subtle">
                    Rotating will immediately deactivate the current link and any printed QR cards.
                  </p>
                  <div className="flex items-center gap-xs">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={rotating}
                      onClick={() => setConfirmRotate(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      isLoading={rotating}
                      onClick={() => void handleRotateLink()}
                    >
                      Confirm Rotation
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Printable Ivory QR Card */}
        <section
          aria-label="Printable wedding QR card"
          className="flex flex-col items-center rounded-md border border-accent/50 bg-[#F8F7F2] px-lg py-xl text-center print:border-outline"
        >
          {couple && <Monogram {...couple} />}
          <p className="mt-md text-sm font-medium text-primary">
            Share your photographs
          </p>
          <h2 className="mt-sm font-editorial text-[32px] font-medium leading-[38px] text-on-surface">
            {weddingTitle}
          </h2>
          <p className="mt-xs text-xs uppercase tracking-[0.14em] tabular-nums text-on-surface-secondary">
            {cityLabel ? `${weddingDateLabel} · ${cityLabel}` : weddingDateLabel}
          </p>

          <div className="my-lg rounded-md border border-outline bg-surface-elevated p-base">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrPreviewSrc}
              alt={`QR code for ${weddingTitle} private photo gallery`}
              width={240}
              height={240}
              className="aspect-square h-auto w-[240px] max-w-full object-contain"
            />
          </div>

          <p className="max-w-[260px] text-sm leading-[22px] text-on-surface-secondary">
            Scan with your phone camera to view our private wedding albums and share your favourite photographs.
          </p>

          <div className="mt-lg flex w-full flex-col gap-xs sm:flex-row sm:flex-wrap sm:justify-center print:hidden">
            <a
              href={`/api/wedding/gallery/qr?format=svg&v=${qrVersion}`}
              download="wedding-gallery-qr.svg"
              className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-primary px-base py-sm text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
            >
              Download SVG
            </a>
            <a
              href={`/api/wedding/gallery/qr?format=png&v=${qrVersion}`}
              download="wedding-gallery-qr.png"
              className="inline-flex min-h-[44px] items-center justify-center rounded-sm border border-outline-strong bg-surface-elevated px-base py-sm text-sm font-medium text-on-surface transition-colors duration-[120ms] ease-out hover:border-primary hover:text-primary"
            >
              Download PNG
            </a>
            <Button variant="outline" onClick={() => window.print()}>
              Print QR Card
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
