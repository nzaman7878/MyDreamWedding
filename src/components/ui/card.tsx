import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/format";

export interface CardProps extends ComponentPropsWithRef<"article"> {
  interactive?: boolean;
}

export function Card({ interactive = false, className, ...props }: CardProps) {
  return (
    <article
      className={cn(
        "rounded-md border border-outline bg-surface-elevated p-lg",
        interactive &&
          "transition-colors duration-[120ms] ease-out hover:border-primary focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-surface",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: ComponentPropsWithRef<"header">) {
  return <header className={cn("flex items-start justify-between gap-base", className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentPropsWithRef<"h3">) {
  return (
    <h3
      className={cn("text-base font-semibold leading-6 tracking-[-0.006em] text-on-surface-elevated", className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: ComponentPropsWithRef<"p">) {
  return (
    <p className={cn("text-[13px] font-normal leading-5 text-on-surface-secondary", className)} {...props} />
  );
}

export function CardContent({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("mt-base", className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentPropsWithRef<"footer">) {
  return (
    <footer
      className={cn("mt-lg flex items-center justify-end gap-sm border-t border-outline pt-base", className)}
      {...props}
    />
  );
}
