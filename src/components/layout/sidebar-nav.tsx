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
  Layers,
  LayoutDashboard,
  Settings,
  UploadCloud,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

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
    label: "Tự luận RAG",
    href: "/essay",
    icon: FileText,
  },
  {
    label: "SQL Lab",
    href: "/sql-lab",
    icon: Database,
  },
  {
    label: "Xuất Anki",
    href: "/anki",
    icon: Layers,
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

  return (
    <nav aria-label="Điều hướng chính" className="flex flex-col gap-1 px-2 py-3">
      {SIDEBAR_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const prefixes = item.matchPrefixes ?? [item.href];
        const isActive = prefixes.some(
          (prefix) =>
            pathname === prefix || pathname?.startsWith(`${prefix}/`)
        );

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
              isActive
                ? "bg-[var(--brand-primary)] text-white"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]",
              collapsed && "justify-center px-2"
            )}
          >
            <Icon
              aria-hidden="true"
              className={cn(
                "h-4 w-4 shrink-0",
                isActive
                  ? "text-white"
                  : "text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]"
              )}
            />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
