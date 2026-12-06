import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          "flex h-10 min-w-0 w-full rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-sm text-[var(--text-primary)] transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-[var(--text-muted)] file:mr-3 file:rounded-full file:border-0 file:bg-[var(--bg-surface-muted)] file:px-3 file:py-1 file:text-xs file:font-medium file:text-[var(--text-primary)] hover:border-[var(--border-strong)] focus-visible:border-[var(--border-focus)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]/20 aria-[invalid=true]:border-[var(--status-danger)] aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-[var(--status-danger)]/18 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
