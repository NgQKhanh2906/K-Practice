import * as React from "react";
import { cn } from "@/lib/utils";

export type SusunTone = "surface" | "editorial" | "meadow" | "sky" | "sun";

const TONE_SURFACE_CLASS: Record<SusunTone, string> = {
  surface: "bg-[var(--bg-surface)] text-[var(--text-primary)]",
  editorial:
    "bg-gradient-to-br from-[var(--bg-editorial)] to-[var(--bg-editorial-deep)] text-white",
  meadow: "bg-[var(--bg-surface-meadow)] text-[var(--text-primary)]",
  sky: "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]",
  sun: "bg-[var(--bg-surface-sun)] text-[var(--text-primary)]",
};

const TONE_TAB_HEX: Record<SusunTone, string> = {
  surface: "#FFFFFF",
  editorial: "#1D5F6E",
  meadow: "#E7F5DF",
  sky: "#E4F1FA",
  sun: "#FEF6D8",
};

export interface SusunCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tabLabel?: string;
  tabTone?: SusunTone;
  tone?: SusunTone;
  cutoutBg?: string;
  cornerAction?: React.ReactNode;
  bodyClassName?: string;
}

export function SusunCard({
  tabLabel,
  tabTone,
  tone = "surface",
  cutoutBg = "var(--bg-canvas)",
  cornerAction,
  className,
  bodyClassName,
  children,
  ...props
}: SusunCardProps) {
  const resolvedTabTone = tabTone ?? tone;
  const tabBg = TONE_TAB_HEX[resolvedTabTone];
  const isIntegratedTab = Boolean(tabLabel && resolvedTabTone === tone);

  return (
    <div className={cn("relative flex flex-col", className)} {...props}>
      {tabLabel && (
        <div className="flex items-end">
          <div
            style={{ "--tab-bg": tabBg } as React.CSSProperties}
            className={cn(
              "susun-tab-cap inline-flex items-center px-5 pt-2.5 pb-2 text-xs font-semibold tracking-tight",
              resolvedTabTone === "editorial"
                ? "text-white"
                : "text-[var(--text-primary)]",
              !isIntegratedTab && "shadow-[0_-4px_12px_-6px_rgba(15,41,56,0.08)]"
            )}
          >
            <span>{tabLabel}</span>
          </div>
        </div>
      )}

      <div
        className={cn(
          "relative flex flex-1 flex-col rounded-[28px] shadow-[var(--shadow-bento-card)] transition-[box-shadow,transform] duration-200",
          tabLabel && "rounded-tl-none",
          tone === "surface" && "border border-[var(--border-default)]",
          TONE_SURFACE_CLASS[tone],
          bodyClassName
        )}
      >
        <div className={cn("min-w-0 flex-1", cornerAction && "pb-12 pr-14 sm:pb-10 sm:pr-14")}>
          {children}
        </div>

        {cornerAction && (
          <div
            style={{ "--cutout-bg": cutoutBg } as React.CSSProperties}
            className="susun-corner-cutout absolute bottom-0 right-0 z-10 flex items-center justify-center pl-2.5 pt-2.5"
          >
            {cornerAction}
          </div>
        )}
      </div>
    </div>
  );
}

export function SusunPillRail({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-1.5 rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-bento-card)] sm:rounded-full",
        className
      )}
      {...props}
    />
  );
}
