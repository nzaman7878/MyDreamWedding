"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui";
import { PasswordField } from "./password-field";

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

export interface ResetPasswordFormProps {
  token: string | null;
}

export function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  if (!token) {
    return (
      <div>
        <div className="mb-xl">
          <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-on-surface md:text-[38px] md:leading-[44px]">
            Reset link unavailable
          </h1>
          <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
            This password reset link is missing or incomplete. Please request a fresh link.
          </p>
        </div>
        <div className="rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl">
          <Link
            href="/forgot-password"
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
          >
            Request New Reset Link
          </Link>
        </div>
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    if (password !== confirmPassword) {
      setFieldErrors({ confirmPassword: "Passwords do not match" });
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(
          payload?.error?.message ?? "Unable to reset password. Please request a new link.",
        );
        return;
      }

      setCompleted(true);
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
          Choose a new password
        </h1>
        <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
          Resetting your password will sign you out of any existing sessions.
        </p>
      </div>

      {completed ? (
        <section
          role="status"
          className="flex flex-col gap-base rounded-md border border-outline bg-surface-elevated p-lg sm:p-xl"
        >
          <h2 className="text-base font-semibold leading-6 text-on-surface">Password updated</h2>
          <p className="text-sm leading-[22px] text-on-surface-secondary">
            Your password has been updated and previous sessions have been signed out. You can now
            sign in with your new password.
          </p>
          <div className="pt-sm">
            <Link
              href="/login"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-sm bg-primary px-lg py-md text-sm font-medium text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
            >
              Sign In to Workspace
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

          <PasswordField
            label="New password"
            name="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            hint="Use 8 or more characters for your password."
            minLength={8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors.password}
          />

          <PasswordField
            label="Confirm new password"
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            minLength={8}
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            error={fieldErrors.confirmPassword}
          />

          <Button type="submit" isLoading={submitting} className="w-full">
            {submitting ? "Updating Password..." : "Update Password"}
          </Button>
        </form>
      )}

      <p className="mt-lg text-center text-sm leading-[22px] text-on-surface-secondary">
        Need a fresh link?{" "}
        <Link href="/forgot-password" className="font-medium text-primary hover:underline">
          Request reset link
        </Link>
      </p>
    </div>
  );
}
