import type { ReactNode } from "react";
import { cn } from "@/lib/format";

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, icon, action, className }: EmptyStateProps) {
  return (
    <section
      className={cn(
        "flex flex-col items-center justify-center rounded-md border border-dashed border-outline-strong bg-surface-elevated px-lg py-3xl text-center",
        className,
      )}
    >
      {icon ? (
        <div
          aria-hidden="true"
          className="mb-base flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-primary"
        >
          {icon}
        </div>
      ) : null}
      <h2 className="text-base font-semibold leading-6 text-on-surface">{title}</h2>
      <p className="mt-xs max-w-(--container-md) text-sm leading-[22px] text-on-surface-secondary">
        {description}
      </p>
      {action ? <div className="mt-lg">{action}</div> : null}
    </section>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  action?: ReactNode;
  className?: string;
}

export function ErrorState({
  title = "Unable to load this section",
  message,
  action,
  className,
}: ErrorStateProps) {
  return (
    <section
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-md border border-error/30 bg-error-subtle px-lg py-2xl text-center",
        className,
      )}
    >
      <h2 className="text-base font-semibold leading-6 text-on-error-subtle">{title}</h2>
      <p className="mt-xs max-w-(--container-md) text-sm leading-[22px] text-on-error-subtle/90">{message}</p>
      {action ? <div className="mt-lg">{action}</div> : null}
    </section>
  );
}
