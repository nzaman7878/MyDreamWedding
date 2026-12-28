"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, InputField } from "@/components/ui";
import { buildAuthHref, getSafeNextPath } from "@/lib/safe-redirect";
import { PasswordField } from "./password-field";

interface ErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, string>;
  };
}

export interface SignupFormProps {
  nextPath?: string | null;
  defaultEmail?: string;
}

export function SignupForm({ nextPath, defaultEmail = "" }: SignupFormProps = {}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState(defaultEmail);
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
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ErrorPayload | null;
        if (payload?.error?.details) {
          setFieldErrors(payload.error.details);
        }
        setFormError(payload?.error?.message ?? "Unable to create account. Please try again.");
        return;
      }

      router.push(getSafeNextPath(nextPath, "/onboarding/create-wedding"));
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
          Begin your wedding plan
        </h1>
        <p className="mt-xs text-sm leading-[22px] text-on-surface-secondary">
          Create your workspace and invite family when you’re ready.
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
          label="Full name"
          name="name"
          type="text"
          autoComplete="name"
          placeholder="Meera Kapoor"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={fieldErrors.name}
        />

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
          autoComplete="new-password"
          placeholder="Create a password"
          hint="Use 8 or more characters for your password."
          minLength={8}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fieldErrors.password}
        />

        <Button type="submit" isLoading={submitting} className="min-h-12 w-full font-semibold">
          {submitting ? "Creating Workspace..." : "Create Wedding Workspace"}
        </Button>
      </form>

      <p className="mt-5 text-center text-sm leading-[22px] text-on-surface-secondary">
        Already have a workspace?{" "}
        <Link href={buildAuthHref("/login", nextPath)} className="font-semibold text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
