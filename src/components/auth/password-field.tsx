"use client";

import { useId, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "@/lib/format";

export interface PasswordFieldProps extends Omit<ComponentPropsWithRef<"input">, "type"> {
  label: string;
  labelAction?: ReactNode;
  hint?: string;
  error?: string;
}

export function PasswordField({
  label,
  labelAction,
  hint,
  error,
  id,
  required,
  className,
  ...props
}: PasswordFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;
  const [visible, setVisible] = useState(false);

  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <div className="flex flex-col gap-xs">
      <div className="flex flex-wrap items-center justify-between gap-x-sm">
        <label
          htmlFor={fieldId}
          className="text-xs font-medium leading-4 tracking-[0.015em] text-on-surface"
        >
          {label}
          {required ? (
            <span aria-hidden="true" className="ml-1 text-error">
              *
            </span>
          ) : null}
        </label>
        {labelAction}
      </div>
      <div className="relative flex items-center">
        <input
          id={fieldId}
          type={visible ? "text" : "password"}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "min-h-[44px] w-full rounded-sm border bg-surface-elevated py-sm pl-md pr-12 text-sm leading-[22px] text-on-surface placeholder:text-on-surface-secondary transition-colors duration-[120ms] ease-out focus:outline-none focus:ring-1 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-60",
            error
              ? "border-error focus:border-error focus:ring-error"
              : "border-outline-strong focus:border-primary focus:ring-primary",
            className,
          )}
          {...props}
        />
        <button
          type="button"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          onClick={() => setVisible((prev) => !prev)}
          className="absolute right-0 inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-sm text-on-surface-secondary transition-colors duration-[120ms] ease-out hover:text-on-surface"
        >
          {visible ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
              <path d="M3 3l18 18" strokeLinecap="round" />
              <path d="M10.58 10.58A2 2 0 0013.42 13.42" strokeLinecap="round" />
              <path d="M9.88 5.09A9.77 9.77 0 0112 5c5 0 9.27 3.11 11 7a11.78 11.78 0 01-4.17 5.08M6.61 6.61A11.77 11.77 0 001 12c1.73 3.89 6 7 11 7a9.77 9.77 0 004.39-1.03" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
              <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" strokeLinejoin="round" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-[13px] leading-5 text-error">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-[13px] leading-5 text-on-surface-secondary">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
