"use client";

import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "@/lib/format";

interface FieldChromeProps {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  htmlFor: string;
  hintId?: string;
  errorId?: string;
  children: ReactNode;
  className?: string;
}

function FieldChrome({
  label,
  hint,
  error,
  required,
  htmlFor,
  hintId,
  errorId,
  children,
  className,
}: FieldChromeProps) {
  return (
    <div className={cn("flex flex-col gap-xs", className)}>
      <label
        htmlFor={htmlFor}
        className="text-xs font-medium leading-4 tracking-[0.015em] text-on-surface"
      >
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-1 text-error">
            *
          </span>
        ) : null}
      </label>
      {children}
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

const controlBaseClasses =
  "w-full min-h-[44px] rounded-sm border bg-surface-elevated px-md py-sm text-sm leading-[22px] text-on-surface placeholder:text-on-surface-secondary transition-colors duration-[120ms] ease-out focus:outline-none focus:ring-1 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-60";

function getControlStateClasses(hasError: boolean): string {
  return hasError
    ? "border-error focus:border-error focus:ring-error"
    : "border-outline-strong focus:border-primary focus:ring-primary";
}

function buildDescribedBy(hasError: boolean, errorId: string, hasHint: boolean, hintId: string) {
  if (hasError) return errorId;
  if (hasHint) return hintId;
  return undefined;
}

export interface InputFieldProps extends ComponentPropsWithRef<"input"> {
  label: string;
  hint?: string;
  error?: string;
  leadingIcon?: ReactNode;
  wrapperClassName?: string;
}

export function InputField({
  label,
  hint,
  error,
  leadingIcon,
  required,
  id,
  className,
  wrapperClassName,
  "aria-describedby": ariaDescribedBy,
  ...props
}: InputFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;
  const describedBy = [ariaDescribedBy, buildDescribedBy(Boolean(error), errorId, Boolean(hint), hintId)]
    .filter(Boolean)
    .join(" ");

  return (
    <FieldChrome
      label={label}
      hint={hint}
      error={error}
      required={required}
      htmlFor={fieldId}
      hintId={hintId}
      errorId={errorId}
      className={wrapperClassName}
    >
      <div className="relative flex items-center">
        {leadingIcon ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-md inline-flex text-on-surface-secondary"
          >
            {leadingIcon}
          </span>
        ) : null}
        <input
          id={fieldId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={cn(
            controlBaseClasses,
            getControlStateClasses(Boolean(error)),
            leadingIcon ? "pl-2xl" : undefined,
            className,
          )}
          {...props}
        />
      </div>
    </FieldChrome>
  );
}

export interface TextAreaFieldProps extends ComponentPropsWithRef<"textarea"> {
  label: string;
  hint?: string;
  error?: string;
  wrapperClassName?: string;
}

export function TextAreaField({
  label,
  hint,
  error,
  required,
  id,
  rows = 4,
  className,
  wrapperClassName,
  "aria-describedby": ariaDescribedBy,
  ...props
}: TextAreaFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;
  const describedBy = [ariaDescribedBy, buildDescribedBy(Boolean(error), errorId, Boolean(hint), hintId)]
    .filter(Boolean)
    .join(" ");

  return (
    <FieldChrome
      label={label}
      hint={hint}
      error={error}
      required={required}
      htmlFor={fieldId}
      hintId={hintId}
      errorId={errorId}
      className={wrapperClassName}
    >
      <textarea
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cn(
          controlBaseClasses,
          "min-h-[96px] resize-y",
          getControlStateClasses(Boolean(error)),
          className,
        )}
        {...props}
      />
    </FieldChrome>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectFieldProps extends ComponentPropsWithRef<"select"> {
  label: string;
  options: readonly SelectOption[];
  placeholder?: string;
  hint?: string;
  error?: string;
  wrapperClassName?: string;
}

export function SelectField({
  label,
  options,
  placeholder,
  hint,
  error,
  required,
  id,
  className,
  wrapperClassName,
  "aria-describedby": ariaDescribedBy,
  ...props
}: SelectFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;
  const describedBy = [ariaDescribedBy, buildDescribedBy(Boolean(error), errorId, Boolean(hint), hintId)]
    .filter(Boolean)
    .join(" ");

  return (
    <FieldChrome
      label={label}
      hint={hint}
      error={error}
      required={required}
      htmlFor={fieldId}
      hintId={hintId}
      errorId={errorId}
      className={wrapperClassName}
    >
      <select
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cn(
          controlBaseClasses,
          getControlStateClasses(Boolean(error)),
          className,
        )}
        {...props}
      >
        {placeholder ? (
          <option value="" disabled={required}>
            {placeholder}
          </option>
        ) : null}
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldChrome>
  );
}
