import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  illustrationSrc?: string;
  illustrationAlt?: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  illustrationSrc,
  illustrationAlt,
  actionLabel,
  actionHref,
  onAction,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[28px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-10 text-center shadow-[var(--shadow-bento-card)]",
        className
      )}
    >
      {illustrationSrc ? (
        <div className="relative mb-5 aspect-[4/3] w-48 overflow-hidden rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] shadow-sm sm:w-56">
          <Image
            src={illustrationSrc}
            alt={illustrationAlt ?? title}
            fill
            sizes="(max-width: 640px) 192px, 224px"
            className="object-cover"
          />
        </div>
      ) : (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
          {icon ?? <BookOpen className="h-6 w-6" />}
        </div>
      )}
      <h3 className="text-base font-semibold text-[var(--text-primary)]">
        {title}
      </h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className="mt-5 inline-flex h-10 items-center justify-center rounded-full bg-[var(--brand-primary)] px-5 text-sm font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color,transform] duration-150 hover:bg-[var(--brand-primary-hover)] active:scale-[0.98]"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && !actionHref && onAction && (
        <Button type="button" onClick={onAction} className="mt-5">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
