import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium leading-tight transition-[background-color,color,border-color] duration-150",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-[var(--brand-primary)] text-white",
        secondary:
          "border-transparent bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]",
        outline:
          "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]",
        success:
          "border-transparent bg-[var(--status-success-bg)] text-[var(--status-success)]",
        warning:
          "border-transparent bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
        danger:
          "border-transparent bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
        info:
          "border-transparent bg-[var(--status-info-bg)] text-[var(--status-info)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { badgeVariants };
