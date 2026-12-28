"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, InputField } from "@/components/ui";
import { buildAuthHref, getSafeNextPath } from "@/lib/safe-redirect";
import { PasswordField } from "./password-field";

interface ErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string>;
  };
}

interface AuthResponsePayload {
  data?: {
    hasWedding?: boolean;
  };
}

export interface LoginFormProps {
  nextPath?: string | null;
}

export function LoginForm({ nextPath }: LoginFormProps = {}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(payload?.error?.message ?? "Unable to sign in. Please try again.");
        return;
      }

      const payload = (await response.json()) as AuthResponsePayload;
      const defaultTarget = payload.data?.hasWedding ? "/app" : "/onboarding/create-wedding";
      router.push(getSafeNextPath(nextPath, defaultTarget));
      router.refresh();
    } catch {
      setFormError("Unable to reach the server. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="mb-5 text-center">
        <h1 className="font-editorial text-[32px] font-medium leading-[38px] text-primary md:text-[38px] md:leading-[44px]">
          Welcome back
        </h1>
        <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
          Sign in to your wedding workspace.
        </p>
      </div>

      <form
        method="post"
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-5 rounded-md border border-outline bg-surface-elevated p-5 sm:p-lg [&_input]:h-12 [&_input]:text-base sm:[&_input]:text-sm [&_label]:text-sm [&_label]:leading-5"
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

        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fieldErrors.password}
          labelAction={
            <Link
              href="/forgot-password"
              className="text-[13px] font-semibold leading-5 text-primary underline-offset-4 hover:underline"
            >
              Forgot password?
            </Link>
          }
        />

        <Button type="submit" isLoading={submitting} className="min-h-12 w-full font-semibold">
          {submitting ? "Signing In..." : "Sign In to Workspace"}
        </Button>
      </form>

      <p className="mt-5 text-center text-sm leading-[22px] text-on-surface-secondary">
        New to MyDreamWedding?{" "}
        <Link href={buildAuthHref("/signup", nextPath)} className="font-semibold text-primary underline-offset-4 hover:underline">
          Plan your wedding
        </Link>
      </p>
    </div>
  );
}
