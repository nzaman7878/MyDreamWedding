"use client";

import { useState, type FormEvent } from "react";
import { Badge, Button, InputField, SelectField, TextAreaField } from "@/components/ui";
import type { WeddingDetails } from "@/modules/wedding/service";

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

interface WeddingResponsePayload {
  data: WeddingDetails;
}

const TIMEZONE_OPTIONS = [
  { value: "Asia/Kolkata", label: "India Standard Time (Asia/Kolkata)" },
  { value: "Asia/Dubai", label: "Gulf Standard Time (Asia/Dubai)" },
  { value: "Europe/London", label: "United Kingdom (Europe/London)" },
  { value: "America/New_York", label: "Eastern Time (America/New_York)" },
  { value: "America/Los_Angeles", label: "Pacific Time (America/Los_Angeles)" },
] as const;

export interface WeddingSettingsFormProps {
  initialWedding: WeddingDetails;
  role: "ADMIN" | "MANAGER";
}

export function WeddingSettingsForm({ initialWedding, role }: WeddingSettingsFormProps) {
  const [wedding, setWedding] = useState<WeddingDetails>(initialWedding);
  const [brideName, setBrideName] = useState(initialWedding.brideName);
  const [groomName, setGroomName] = useState(initialWedding.groomName);
  const [weddingDate, setWeddingDate] = useState(initialWedding.weddingDate);
  const [timeZone, setTimeZone] = useState(initialWedding.timeZone);
  const [city, setCity] = useState(initialWedding.location.city ?? "");
  const [state, setState] = useState(initialWedding.location.state ?? "");
  const [formattedAddress, setFormattedAddress] = useState(
    initialWedding.location.formattedAddress ?? "",
  );
  const [title, setTitle] = useState(initialWedding.title ?? "");
  const [description, setDescription] = useState(initialWedding.description ?? "");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    setFormError(null);
    setFieldErrors({});

    try {
      const response = await fetch("/api/wedding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brideName,
          groomName,
          weddingDate,
          timeZone,
          title,
          description,
          location: {
            city,
            state,
            formattedAddress,
          },
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(payload?.error?.message ?? "Unable to save wedding details.");
        return;
      }

      const payload = (await response.json()) as WeddingResponsePayload;
      setWedding(payload.data);
      setBrideName(payload.data.brideName);
      setGroomName(payload.data.groomName);
      setWeddingDate(payload.data.weddingDate);
      setTimeZone(payload.data.timeZone);
      setCity(payload.data.location.city ?? "");
      setState(payload.data.location.state ?? "");
      setFormattedAddress(payload.data.location.formattedAddress ?? "");
      setTitle(payload.data.title ?? "");
      setDescription(payload.data.description ?? "");
      setSaveMessage("Wedding details saved.");
    } catch {
      setFormError("Unable to reach the server. Please check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-xl">
      <div className="flex flex-wrap items-start justify-between gap-base border-b border-outline pb-lg">
        <div>
          <p className="mb-xs text-xs font-medium uppercase leading-4 tracking-[0.14em] text-on-surface-secondary">
            Settings
          </p>
          <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
            Wedding Details
          </h1>
          <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
            Changes update your workspace and invitations while keeping your wedding website URL
            stable.
          </p>
        </div>
        <Badge variant="primary">{role === "ADMIN" ? "Admin" : "Manager"}</Badge>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-lg rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl"
      >
        {formError ? (
          <div
            role="alert"
            className="rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-sm leading-[22px] text-on-error-subtle"
          >
            {formError}
          </div>
        ) : null}

        {saveMessage ? (
          <div
            role="status"
            className="rounded-sm border border-success/30 bg-success-subtle px-md py-sm text-sm leading-[22px] text-on-success-subtle"
          >
            {saveMessage}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
          <InputField
            label="Bride's name"
            name="brideName"
            required
            value={brideName}
            onChange={(event) => setBrideName(event.target.value)}
            error={fieldErrors.brideName}
          />
          <InputField
            label="Groom's name"
            name="groomName"
            required
            value={groomName}
            onChange={(event) => setGroomName(event.target.value)}
            error={fieldErrors.groomName}
          />
        </div>

        <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
          <InputField
            label="Primary wedding date"
            name="weddingDate"
            type="date"
            required
            value={weddingDate}
            onChange={(event) => setWeddingDate(event.target.value)}
            error={fieldErrors.weddingDate}
          />
          <SelectField
            label="Timezone"
            name="timeZone"
            options={TIMEZONE_OPTIONS}
            value={timeZone}
            onChange={(event) => setTimeZone(event.target.value)}
            error={fieldErrors.timeZone}
          />
        </div>

        <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
          <InputField
            label="Wedding city"
            name="city"
            required
            value={city}
            onChange={(event) => setCity(event.target.value)}
            error={fieldErrors["location.city"]}
          />
          <InputField
            label="State"
            name="state"
            value={state}
            onChange={(event) => setState(event.target.value)}
            error={fieldErrors["location.state"]}
          />
        </div>

        <InputField
          label="Full location address"
          name="formattedAddress"
          placeholder="Udaipur, Rajasthan, India"
          value={formattedAddress}
          onChange={(event) => setFormattedAddress(event.target.value)}
          error={fieldErrors["location.formattedAddress"]}
        />

        <InputField
          label="Wedding title"
          name="title"
          placeholder="Aarav & Meera"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={fieldErrors.title}
        />

        <TextAreaField
          label="Description"
          name="description"
          rows={3}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          error={fieldErrors.description}
        />

        <div className="rounded-sm border border-outline bg-surface p-base">
          <p className="text-xs font-medium leading-4 text-on-surface-secondary">
            Stable wedding website address
          </p>
          <p className="mt-xs font-mono text-sm text-on-surface">/w/{wedding.website.slug}</p>
        </div>

        <div className="flex justify-end border-t border-outline pt-base">
          <Button type="submit" isLoading={saving}>
            {saving ? "Saving Details..." : "Save Wedding Details"}
          </Button>
        </div>
      </form>
    </div>
  );
}
