"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { signOut } from "@/lib/auth/auth-client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SidebarNav } from "./sidebar-nav";
import { ThemeToggle } from "./theme-toggle";

export interface AppShellUser {
  id: string;
  name: string;
  email: string;
}

interface AppShellProps {
  user: AppShellUser;
  children: React.ReactNode;
}

function BrandMark() {
  return (
    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--brand-primary)] font-mono text-sm font-bold text-white">
      K
    </span>
  );
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpenedPath, setMobileOpenedPath] = React.useState<string | null>(
    null
  );
  const [signingOut, setSigningOut] = React.useState(false);

  const mobileOpen = mobileOpenedPath === (pathname ?? "");
  const setMobileOpen = (open: boolean) => {
    setMobileOpenedPath(open ? (pathname ?? "") : null);
  };
  const isFullscreenCbt = pathname?.startsWith("/cbt/session") ?? false;

  if (isFullscreenCbt) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        {children}
      </div>
    );
  }

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--bg-surface)] transition-all duration-200 md:flex",
          collapsed ? "w-16" : "w-60"
        )}
      >
        <div
          className={cn(
            "flex h-14 items-center border-b border-[var(--border-default)] px-3",
            collapsed ? "justify-center" : "justify-between"
          )}
        >
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 font-semibold tracking-tight text-[var(--text-primary)]"
          >
            <BrandMark />
            {!collapsed && <span className="text-base">K-Practice</span>}
          </Link>
          {!collapsed && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setCollapsed(true)}
              aria-label="Thu gọn thanh điều hướng"
              title="Thu gọn thanh điều hướng"
              className="h-8 w-8"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          <SidebarNav collapsed={collapsed} />
        </div>

        <div className="border-t border-[var(--border-default)] p-2">
          {collapsed ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setCollapsed(false)}
              aria-label="Mở rộng thanh điều hướng"
              title="Mở rộng thanh điều hướng"
              className="w-full"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-md bg-[var(--bg-surface-muted)] px-2.5 py-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {user.name}
                </p>
                <p className="truncate text-[11px] text-[var(--text-secondary)]">
                  {user.email}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleSignOut}
                disabled={signingOut}
                aria-label="Đăng xuất"
                title="Đăng xuất"
                className="h-8 w-8 shrink-0"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 max-w-[80vw] flex-col border-r border-[var(--border-default)] bg-[var(--bg-surface)]">
            <div className="flex h-14 items-center justify-between border-b border-[var(--border-default)] px-4">
              <Link
                href="/dashboard"
                className="flex items-center gap-2.5 font-semibold text-[var(--text-primary)]"
              >
                <BrandMark />
                <span>K-Practice</span>
              </Link>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setMobileOpen(false)}
                aria-label="Đóng menu"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <SidebarNav onNavigate={() => setMobileOpen(false)} />
            </div>

            <div className="border-t border-[var(--border-default)] p-3">
              <div className="flex items-center justify-between gap-2 rounded-md bg-[var(--bg-surface-muted)] px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {user.name}
                  </p>
                  <p className="truncate text-[11px] text-[var(--text-secondary)]">
                    {user.email}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleSignOut}
                  disabled={signingOut}
                  aria-label="Đăng xuất"
                  className="h-8 w-8 shrink-0"
                >
                  <LogOut className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 md:px-6">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="md:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu điều hướng"
            >
              <Menu className="h-4 w-4" />
            </Button>
            <span className="text-sm font-medium text-[var(--text-secondary)]">
              Academic Focus Studio
            </span>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSignOut}
              disabled={signingOut}
              className="hidden sm:inline-flex"
            >
              <LogOut className="h-3.5 w-3.5" />
              {signingOut ? "Đang thoát..." : "Đăng xuất"}
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
