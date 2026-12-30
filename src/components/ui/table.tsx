import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/format";

export interface TableProps extends ComponentPropsWithRef<"table"> {
  wrapperClassName?: string;
}

export function Table({ className, wrapperClassName, ...props }: TableProps) {
  return (
    <div
      className={cn(
        "w-full overflow-x-auto overscroll-x-contain rounded-md border border-outline bg-surface-elevated",
        wrapperClassName,
      )}
    >
      <table className={cn("w-full border-collapse text-left", className)} {...props} />
    </div>
  );
}

export function TableHead({ className, ...props }: ComponentPropsWithRef<"thead">) {
  return <thead className={cn("border-b border-outline bg-surface", className)} {...props} />;
}

export function TableBody({ className, ...props }: ComponentPropsWithRef<"tbody">) {
  return <tbody className={cn("divide-y divide-outline", className)} {...props} />;
}

export interface TableRowProps extends ComponentPropsWithRef<"tr"> {
  selected?: boolean;
}

export function TableRow({ selected = false, className, ...props }: TableRowProps) {
  return (
    <tr
      aria-selected={selected || undefined}
      className={cn(
        "transition-colors duration-[120ms] ease-out",
        selected ? "bg-primary-subtle" : "hover:bg-surface",
        className,
      )}
      {...props}
    />
  );
}

export interface TableHeaderCellProps extends ComponentPropsWithRef<"th"> {
  align?: "left" | "center" | "right";
}

export function TableHeaderCell({
  align = "left",
  scope = "col",
  className,
  ...props
}: TableHeaderCellProps) {
  return (
    <th
      scope={scope}
      className={cn(
        "px-base py-md text-sm font-medium leading-5 tracking-[0.015em] text-on-surface-secondary",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
      {...props}
    />
  );
}

export interface TableCellProps extends ComponentPropsWithRef<"td"> {
  align?: "left" | "center" | "right";
  numeric?: boolean;
}

export function TableCell({
  align = "left",
  numeric = false,
  className,
  ...props
}: TableCellProps) {
  return (
    <td
      className={cn(
        "px-base py-md text-[15px] leading-[22px] text-on-surface-elevated",
        align === "right" && "text-right",
        align === "center" && "text-center",
        numeric && "tabular-nums",
        className,
      )}
      {...props}
    />
  );
}
