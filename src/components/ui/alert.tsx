import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "relative w-full rounded-[18px] border p-4 text-sm shadow-[var(--shadow-bento-card)]",
  {
    variants: {
      variant: {
        default:
          "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]",
        info:
          "border-[var(--status-info)]/25 bg-[var(--status-info-bg)] text-[var(--status-info)]",
        success:
          "border-[var(--status-success)]/25 bg-[var(--status-success-bg)] text-[var(--status-success)]",
        warning:
          "border-[var(--status-warning)]/25 bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
        danger:
          "border-[var(--status-danger)]/25 bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {}

export function Alert({ className, variant, ...props }: AlertProps) {
  return (
    <div
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

export function AlertTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h5
      className={cn("mb-1 font-semibold leading-none tracking-tight", className)}
      {...props}
    />
  );
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <div
      className={cn("text-sm leading-relaxed opacity-95", className)}
      {...props}
    />
  );
}
