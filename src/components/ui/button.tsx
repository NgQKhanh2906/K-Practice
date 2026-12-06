import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-55",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--brand-primary)] text-white shadow-[var(--shadow-brand-pill)] hover:-translate-y-[0.5px] hover:bg-[var(--brand-primary-hover)] hover:shadow-[0_10px_24px_-8px_rgba(27,107,116,0.62)]",
        meadow:
          "bg-[var(--brand-meadow)] text-white shadow-[0_8px_20px_-8px_rgba(63,145,66,0.52)] hover:-translate-y-[0.5px] hover:bg-[#357E38]",
        secondary:
          "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] hover:bg-[#D5E9F7]",
        outline:
          "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-muted)]",
        ghost:
          "text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]",
        destructive:
          "bg-[var(--status-danger)] text-white hover:bg-[#991B1B]",
        link: "text-[var(--brand-primary)] underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-5 py-2",
        sm: "h-8 px-3.5 text-xs",
        lg: "h-11 px-6",
        icon: "h-9 w-9 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export type ButtonFeedbackState = "idle" | "success" | "error";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
  loadingText?: string;
  feedbackState?: ButtonFeedbackState;
  feedbackText?: string;
}

export function Button({
  className,
  variant,
  size,
  type = "button",
  loading = false,
  loadingText,
  feedbackState = "idle",
  feedbackText,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  const isIconOnly = size === "icon";

  const feedbackClasses =
    !loading && feedbackState === "success"
      ? "border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)] shadow-none hover:bg-[var(--status-success-bg)]"
      : !loading && feedbackState === "error"
        ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] shadow-none hover:bg-[var(--status-danger-bg)]"
        : "";

  let content: React.ReactNode = children;
  if (loading) {
    content = (
      <>
        <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
        {!isIconOnly && <span>{loadingText ?? children}</span>}
      </>
    );
  } else if (feedbackState === "success") {
    content = isIconOnly ? (
      <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
    ) : (
      <>
        <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span>{feedbackText ?? children}</span>
      </>
    );
  } else if (feedbackState === "error") {
    content = isIconOnly ? (
      <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
    ) : (
      <>
        <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span>{feedbackText ?? children}</span>
      </>
    );
  }

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading ? "true" : undefined}
      data-loading={loading ? "true" : undefined}
      data-feedback={feedbackState !== "idle" ? feedbackState : undefined}
      className={cn(
        buttonVariants({ variant, size }),
        feedbackClasses,
        loading && "disabled:opacity-80",
        className
      )}
      {...props}
    >
      {content}
    </button>
  );
}

export { buttonVariants };
