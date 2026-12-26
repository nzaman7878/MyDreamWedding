import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "@/lib/format";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "destructive";
export type ButtonSize = "md" | "sm" | "icon";

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-on-primary hover:bg-primary-hover focus-visible:ring-primary",
  secondary:
    "bg-surface-muted text-on-surface-muted hover:bg-outline focus-visible:ring-primary",
  outline:
    "border border-outline-strong bg-surface-elevated text-on-surface hover:border-primary hover:text-primary focus-visible:ring-primary",
  ghost:
    "bg-transparent text-on-surface hover:bg-surface-muted focus-visible:ring-primary",
  destructive:
    "bg-error text-on-error hover:opacity-90 focus-visible:ring-error",
};

const sizeClasses: Record<ButtonSize, string> = {
  md: "min-h-[44px] px-lg py-md text-sm",
  sm: "min-h-[44px] px-base py-sm text-sm",
  icon: "h-[44px] w-[44px] p-0",
};

export interface ButtonProps extends ComponentPropsWithRef<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  isLoading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  type = "button",
  leadingIcon,
  trailingIcon,
  isLoading = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || isLoading);
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-sm rounded-sm font-medium leading-5 tracking-[0.007em] transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-40",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      {leadingIcon ? <span aria-hidden="true" className="inline-flex shrink-0">{leadingIcon}</span> : null}
      {children}
      {trailingIcon ? <span aria-hidden="true" className="inline-flex shrink-0">{trailingIcon}</span> : null}
    </button>
  );
}
