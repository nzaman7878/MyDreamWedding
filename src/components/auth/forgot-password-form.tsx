"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, InputField } from "@/components/ui";

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(payload?.error?.message ?? "Unable to request a reset link. Please try again.");
        return;
      }

      setSubmitted(true);
    } catch {
      setFormError("Unable to reach the server. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="mb-xl">
        <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
          Reset your password
        </h1>
        <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
          Enter the email address for your workspace and we&apos;ll send a single-use reset link.
        </p>
      </div>

      {submitted ? (
        <section
          role="status"
          className="flex flex-col gap-base rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl"
        >
          <h2 className="text-base font-semibold leading-6 text-on-surface">Check your inbox</h2>
          <p className="text-sm leading-[22px] text-on-surface-secondary">
            If an account exists for <span className="font-medium text-on-surface">{email}</span>,
            we have sent a password reset link. It will expire in 60 minutes.
          </p>
          <div className="pt-sm">
            <Link
              href="/login"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
            >
              Return to Sign In
            </Link>
          </div>
        </section>
      ) : (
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

          <InputField
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="meera@example.com"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldErrors.email}
          />

          <Button type="submit" isLoading={submitting} className="w-full">
            {submitting ? "Sending Link..." : "Send Reset Link"}
          </Button>
        </form>
      )}

      <p className="mt-lg text-center text-sm leading-[22px] text-on-surface-secondary">
        Remembered your password?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
