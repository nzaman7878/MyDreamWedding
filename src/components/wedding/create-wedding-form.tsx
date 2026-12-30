"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button, InputField, SelectField, TextAreaField } from "@/components/ui";

interface ErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, string>;
  };
}

const TIMEZONE_OPTIONS = [
  { value: "Asia/Kolkata", label: "India Standard Time (Asia/Kolkata)" },
  { value: "Asia/Dubai", label: "Gulf Standard Time (Asia/Dubai)" },
  { value: "Europe/London", label: "United Kingdom (Europe/London)" },
  { value: "America/New_York", label: "Eastern Time (America/New_York)" },
  { value: "America/Los_Angeles", label: "Pacific Time (America/Los_Angeles)" },
] as const;

export function CreateWeddingForm() {
  const extras = useRef<HTMLDetailsElement>(null);
  const router = useRouter();
  const [brideName, setBrideName] = useState("");
  const [groomName, setGroomName] = useState("");
  const [weddingDate, setWeddingDate] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [timeZone, setTimeZone] = useState("Asia/Kolkata");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    if (!/^\d{4}-\d{2}-\d{2}$/.test(weddingDate.trim())) {
      setFieldErrors({ weddingDate: "Enter a valid wedding date (YYYY-MM-DD)" });
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/wedding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brideName,
          groomName,
          weddingDate,
          timeZone,
          ...(title.trim() ? { title: title.trim() } : {}),
          ...(description.trim() ? { description: description.trim() } : {}),
          location: {
            city,
            ...(state.trim() ? { state: state.trim() } : {}),
            country: "India",
            formattedAddress: state.trim() ? `${city.trim()}, ${state.trim()}, India` : city.trim(),
          },
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.code === "ALREADY_HAS_WEDDING") {
          router.push("/app");
          router.refresh();
          return;
        }
        if (payload?.error?.details) {
          const errors = payload.error.details;
          if (extras.current && (errors.title || errors.description)) extras.current.open = true;
          setFieldErrors(errors);
        }
        setFormError(payload?.error?.message ?? "Unable to create wedding. Please try again.");
        return;
      }

      router.push("/app");
      router.refresh();
    } catch {
      setFormError("Unable to reach the server. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="mb-base">
        <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
          Your wedding details
        </h1>
        <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
          Start with your names, date and city. You can change these later.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-base rounded-md border border-outline bg-surface-elevated p-base sm:p-xl"
      >
        {formError ? (
          <div
            role="alert"
            className="rounded-sm border border-error/30 bg-error-subtle px-md py-sm text-sm leading-[22px] text-on-error-subtle"
          >
            {formError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-base sm:grid-cols-2">
          <InputField
            label="Bride's name"
            name="brideName"
            placeholder="Meera"
            required
            value={brideName}
            onChange={(event) => setBrideName(event.target.value)}
            error={fieldErrors.brideName}
          />
          <InputField
            label="Groom's name"
            name="groomName"
            placeholder="Aarav"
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
            placeholder="Udaipur"
            required
            value={city}
            onChange={(event) => setCity(event.target.value)}
            error={fieldErrors["location.city"]}
          />
          <InputField
            label="State"
            name="state"
            placeholder="Rajasthan"
            value={state}
            onChange={(event) => setState(event.target.value)}
            error={fieldErrors["location.state"]}
          />
        </div>

        <details ref={extras} className="border-t border-outline">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between text-sm font-semibold text-primary group">
            Wedding title and welcome note (optional)
            <span aria-hidden="true" className="ml-sm group-open:rotate-180">⌄</span>
          </summary>
          <div className="grid gap-base pt-xs">
            <InputField
              label="Wedding title (optional)"
              name="title"
              placeholder={groomName.trim() && brideName.trim() ? `${groomName.trim()} & ${brideName.trim()}` : "Aarav & Meera"}
              hint="Shown across your dashboard, invitations, and wedding website."
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              error={fieldErrors.title}
            />

            <TextAreaField
              label="Short welcome note (optional)"
              name="description"
              placeholder="We are delighted to celebrate three days of love and laughter with you."
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              error={fieldErrors.description}
            />
          </div>
        </details>

        <Button type="submit" isLoading={submitting} className="w-full">
          {submitting ? "Creating Wedding..." : "Create Wedding Workspace"}
        </Button>
      </form>
    </div>
  );
}
