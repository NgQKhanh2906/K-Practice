import * as React from "react";
import { cn } from "@/lib/utils";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export function Textarea({ className, ...props }: TextareaProps) {
  return (
    <textarea
      className={cn(
        "flex min-h-[96px] min-w-0 w-full rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--text-primary)] transition-[border-color,box-shadow] duration-150 placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)] focus-visible:border-[var(--border-focus)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]/20 aria-[invalid=true]:border-[var(--status-danger)] aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-[var(--status-danger)]/18 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}
