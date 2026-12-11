"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  CheckSquare,
  Database,
  FileQuestion,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Loader2,
  Settings,
  Trophy,
  UploadCloud,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavigationStatus } from "./navigation-progress";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  matchPrefixes?: string[];
}

export const SIDEBAR_NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Môn học",
    href: "/subjects",
    icon: BookOpen,
  },
  {
    label: "Tài liệu chung",
    href: "/materials",
    icon: FolderOpen,
  },
  {
    label: "Nhập tài liệu",
    href: "/ingest",
    icon: UploadCloud,
  },
  {
    label: "Hậu kiểm",
    href: "/verify",
    icon: CheckSquare,
  },
  {
    label: "Trắc nghiệm & CBT",
    href: "/quiz",
    icon: FileQuestion,
    matchPrefixes: ["/quiz", "/cbt"],
  },
  {
    label: "Luyện Tự luận",
    href: "/essay",
    icon: FileText,
  },
  {
    label: "SQL Lab",
    href: "/sql-lab",
    icon: Database,
  },
  {
    label: "Thi thử & Xếp hạng",
    href: "/contests",
    icon: Trophy,
    matchPrefixes: ["/contests", "/leaderboard"],
  },
  {
    label: "Cài đặt",
    href: "/settings",
    icon: Settings,
  },
];

interface SidebarNavProps {
  collapsed?: boolean;
  onNavigate?: () => void;
}

export function SidebarNav({
  collapsed = false,
  onNavigate,
}: SidebarNavProps) {
  const pathname = usePathname();
  const { pendingHref } = useNavigationStatus();

  return (
    <nav
      aria-label="Điều hướng chính"
      className={cn(
        "flex flex-col gap-1.5 py-2",
        collapsed ? "items-center px-2" : "px-3"
      )}
    >
      {SIDEBAR_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const prefixes = item.matchPrefixes ?? [item.href];
        const isActive = prefixes.some(
          (prefix) =>
            pathname === prefix || pathname?.startsWith(`${prefix}/`)
        );
        const isPending =
          pendingHref !== null &&
          (pendingHref === item.href || pendingHref.startsWith(`${item.href}?`));

        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            aria-label={collapsed ? item.label : undefined}
            aria-busy={isPending ? "true" : undefined}
            className={cn(
              "group flex items-center rounded-full text-sm font-medium transition-[background-color,color,box-shadow,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] active:scale-[0.98]",
              collapsed
                ? "h-11 w-11 justify-center"
                : "w-full gap-3 px-3.5 py-2.5",
              isActive
                ? "bg-[var(--brand-primary)] text-white shadow-[var(--shadow-brand-pill)]"
                : isPending
                  ? "bg-[var(--brand-primary)]/12 text-[var(--brand-primary)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            )}
          >
            {isPending && !isActive ? (
              <Loader2
                aria-hidden="true"
                className="h-4 w-4 shrink-0 animate-spin text-[var(--brand-primary)]"
              />
            ) : (
              <Icon
                aria-hidden="true"
                className={cn(
                  "h-4 w-4 shrink-0 transition-[color] duration-150",
                  isActive
                    ? "text-white"
                    : "text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]"
                )}
              />
            )}
            {!collapsed && <span className="truncate">{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
