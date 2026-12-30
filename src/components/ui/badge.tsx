import type { ReactNode } from "react";
import { cn } from "@/lib/format";

export type BadgeVariant = "success" | "warning" | "error" | "info" | "primary" | "neutral";

const badgeStyles: Record<BadgeVariant, { container: string; dot: string }> = {
  success: {
    container: "bg-success-subtle text-on-success-subtle",
    dot: "bg-success",
  },
  warning: {
    container: "bg-warning-subtle text-on-warning-subtle",
    dot: "bg-warning",
  },
  error: {
    container: "bg-error-subtle text-on-error-subtle",
    dot: "bg-error",
  },
  info: {
    container: "bg-info-subtle text-on-info-subtle",
    dot: "bg-info",
  },
  primary: {
    container: "bg-primary-subtle text-on-primary-subtle",
    dot: "bg-primary",
  },
  neutral: {
    container: "bg-surface-muted text-on-surface-muted",
    dot: "bg-on-surface-secondary",
  },
};

export interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

export function Badge({ children, variant = "neutral", dot = false, className }: BadgeProps) {
  const styles = badgeStyles[variant];
  return (
    <span
      role="status"
      className={cn(
        "inline-flex items-center gap-xs rounded-sm px-sm py-xs text-[13px] font-semibold leading-4 tracking-[0.02em]",
        styles.container,
        className,
      )}
    >
      {dot ? (
        <span className={cn("h-1.5 w-1.5 rounded-full", styles.dot)} aria-hidden="true" />
      ) : null}
      <span>{children}</span>
    </span>
  );
}

export interface NumericBadgeProps {
  value: number;
  label?: string;
  className?: string;
}

export function NumericBadge({ value, label, className }: NumericBadgeProps) {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn(
        "inline-flex h-6 min-w-6 items-center justify-center rounded-sm bg-surface-muted px-sm text-[13px] font-semibold leading-4 tabular-nums text-on-surface-muted",
        className,
      )}
    >
      {value}
    </span>
  );
}
