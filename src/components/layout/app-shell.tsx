"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Database,
  FileQuestion,
  FileText,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Search,
  X,
} from "lucide-react";
import { signOut } from "@/lib/auth/auth-client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { CommandPalette } from "./command-palette";
import { useNavigationStatus } from "./navigation-progress";
import { OfflineQueueBanner } from "./offline-queue-banner";
import { SIDEBAR_NAV_ITEMS, SidebarNav } from "./sidebar-nav";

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
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] p-1 shadow-sm ring-1 ring-[var(--border-default)]">
      <Image
        src="/images/logo-kpractice.png"
        alt="Logo K-Practice"
        width={28}
        height={28}
        className="h-7 w-7 object-contain"
      />
    </span>
  );
}

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "KP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function resolvePageTitle(pathname: string | null): string {
  if (!pathname) return "K-Practice Studio";
  if (pathname.startsWith("/cbt")) return "Phòng thi Trộn chương";
  const matched = SIDEBAR_NAV_ITEMS.find((item) => {
    const prefixes = item.matchPrefixes ?? [item.href];
    return prefixes.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
  });
  return matched ? matched.label : "K-Practice Studio";
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { isNavigating, pendingHref, navigate } = useNavigationStatus();
  const { toast } = useToast();
  const [collapsed, setCollapsed] = React.useState(true);
  const [mobileOpenedPath, setMobileOpenedPath] = React.useState<string | null>(
    null
  );
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const [headerDocked, setHeaderDocked] = React.useState(false);
  const headerSentinelRef = React.useRef<HTMLDivElement>(null);
  const mobileCloseButtonRef = React.useRef<HTMLButtonElement>(null);

  const mobileOpen = mobileOpenedPath === (pathname ?? "");
  const setMobileOpen = (open: boolean) => {
    setMobileOpenedPath(open ? (pathname ?? "") : null);
  };
  const isFullscreenCbt = pathname?.startsWith("/cbt/session") ?? false;

  React.useEffect(() => {
    if (!mobileOpen || isFullscreenCbt) return;

    const previousActive =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    mobileCloseButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileOpenedPath(null);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previousActive && previousActive.isConnected) {
        previousActive.focus();
      }
    };
  }, [mobileOpen, isFullscreenCbt]);

  React.useEffect(() => {
    if (isFullscreenCbt) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreenCbt]);

  React.useEffect(() => {
    if (isFullscreenCbt) return;
    const sentinel = headerSentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        setHeaderDocked(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isFullscreenCbt]);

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
      toast.info("Đã đăng xuất tài khoản");
      navigate("/login");
      router.refresh();
    } catch {
      toast.error("Không thể đăng xuất", "Vui lòng thử lại sau giây lát.");
    } finally {
      setSigningOut(false);
    }
  };

  const pageTitle = resolvePageTitle(pathname);
  const initials = getUserInitials(user.name);

  const mobileDockItems = [
    {
      label: "Dashboard",
      href: "/dashboard",
      icon: LayoutDashboard,
      active:
        pathname === "/dashboard" || pathname?.startsWith("/dashboard/"),
    },
    {
      label: "CBT",
      href: "/quiz",
      icon: FileQuestion,
      active:
        pathname === "/quiz" ||
        pathname?.startsWith("/quiz/") ||
        pathname === "/cbt" ||
        pathname?.startsWith("/cbt/"),
    },
    {
      label: "SQL Lab",
      href: "/sql-lab",
      icon: Database,
      active: pathname === "/sql-lab" || pathname?.startsWith("/sql-lab/"),
    },
    {
      label: "Tự luận",
      href: "/essay",
      icon: FileText,
      active: pathname === "/essay" || pathname?.startsWith("/essay/"),
    },
  ];

  return (
    <div className="nature-canvas-bg flex min-h-screen text-[var(--text-primary)] md:gap-4 md:p-4">
      {/* Desktop Floating Pill Rail */}
      <aside
        aria-label="Thanh điều hướng studio"
        className={cn(
          "relative hidden shrink-0 flex-col rounded-[30px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-bento-float)] transition-[width] duration-200 ease-out md:sticky md:top-4 md:flex md:h-[calc(100vh-2rem)]",
          collapsed ? "w-[78px]" : "w-[238px]"
        )}
      >
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-label={
            collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"
          }
          title={
            collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"
          }
          className="absolute -right-3.5 top-7 z-20 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-sm transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </button>

        <div
          className={cn(
            "flex h-16 shrink-0 items-center px-4",
            collapsed ? "justify-center" : "justify-start"
          )}
        >
          <Link
            href="/dashboard"
            prefetch={false}
            className="flex items-center gap-2.5 rounded-full font-semibold tracking-tight text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            <BrandMark />
            {!collapsed && <span className="text-base font-bold">K-Practice</span>}
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <SidebarNav collapsed={collapsed} />
        </div>

        <div className="shrink-0 p-3">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2 rounded-[22px] bg-[var(--bg-surface-muted)] py-2.5">
              <div
                title={`${user.name} (${user.email})`}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface)] text-xs font-bold text-[var(--brand-primary)] shadow-sm"
              >
                {initials}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleSignOut}
                loading={signingOut}
                aria-label="Đăng xuất"
                title="Đăng xuất"
                className="h-9 w-9 rounded-full"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-[22px] bg-[var(--bg-surface-muted)] px-2.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-xs font-bold text-[var(--brand-primary)] shadow-sm">
                  {initials}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {user.name}
                  </p>
                  <p className="truncate text-[11px] text-[var(--text-secondary)]">
                    {user.email}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleSignOut}
                loading={signingOut}
                aria-label="Đăng xuất"
                title="Đăng xuất"
                className="h-8 w-8 shrink-0 rounded-full bg-[var(--bg-surface)]"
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
            className="fixed inset-0 bg-[#0F2938]/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 m-3 flex w-72 max-w-[82vw] flex-col rounded-[30px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-bento-float)]">
            <div className="flex h-16 items-center justify-between px-4">
              <Link
                href="/dashboard"
                prefetch={false}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 font-semibold text-[var(--text-primary)]"
              >
                <BrandMark />
                <span className="font-bold">K-Practice</span>
              </Link>
              <button
                ref={mobileCloseButtonRef}
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Đóng menu"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-primary)] transition-[background-color,color,transform] duration-150 hover:bg-[#D5E9F7] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <SidebarNav onNavigate={() => setMobileOpen(false)} />
            </div>

            <div className="p-3">
              <div className="flex items-center justify-between gap-2 rounded-[22px] bg-[var(--bg-surface-muted)] px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-xs font-bold text-[var(--brand-primary)] shadow-sm">
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {user.name}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-secondary)]">
                      {user.email}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleSignOut}
                  loading={signingOut}
                  aria-label="Đăng xuất"
                  className="h-8 w-8 shrink-0 rounded-full bg-[var(--bg-surface)]"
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
        <div
          ref={headerSentinelRef}
          aria-hidden="true"
          className="pointer-events-none h-px w-full"
        />
        <header
          className={cn(
            "sticky top-0 z-30 mt-3 flex h-14 items-center justify-between gap-2 border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 transition-[border-radius,margin,box-shadow] duration-200 ease-out md:mt-0 md:px-5",
            headerDocked
              ? "mx-4 rounded-t-none rounded-b-[28px] border-t-0 shadow-[0_14px_32px_-14px_rgba(15,41,56,0.22),0_4px_12px_-4px_rgba(27,107,116,0.10)] md:mx-4 lg:mx-5"
              : "mx-3 rounded-full shadow-[var(--shadow-bento-card)] md:mx-0"
          )}
        >
          {/* Left inverted concave droplet meniscus */}
          <svg
            aria-hidden="true"
            viewBox="0 0 21 20"
            fill="none"
            className={cn(
              "pointer-events-none absolute -left-4 top-0 h-4 w-[17px] transition-opacity duration-200 lg:-left-5 lg:h-5 lg:w-[21px]",
              headerDocked ? "opacity-100" : "opacity-0"
            )}
          >
            <path
              d="M 0 0 L 21 0 L 21 20 L 19.5 20 A 19.5 19.5 0 0 0 0 0.5 Z"
              fill="var(--bg-surface)"
            />
            <path
              d="M 19.5 20 A 19.5 19.5 0 0 0 0 0.5"
              stroke="var(--border-default)"
              strokeWidth="1"
            />
          </svg>
          {/* Right inverted concave droplet meniscus */}
          <svg
            aria-hidden="true"
            viewBox="0 0 21 20"
            fill="none"
            className={cn(
              "pointer-events-none absolute -right-4 top-0 h-4 w-[17px] -scale-x-100 transition-opacity duration-200 lg:-right-5 lg:h-5 lg:w-[21px]",
              headerDocked ? "opacity-100" : "opacity-0"
            )}
          >
            <path
              d="M 0 0 L 21 0 L 21 20 L 19.5 20 A 19.5 19.5 0 0 0 0 0.5 Z"
              fill="var(--bg-surface)"
            />
            <path
              d="M 19.5 20 A 19.5 19.5 0 0 0 0 0.5"
              stroke="var(--border-default)"
              strokeWidth="1"
            />
          </svg>
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/?view=landing"
              prefetch={false}
              className="flex shrink-0 items-center gap-2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              aria-label="Về trang Landing K-Practice"
              title="Về trang chủ K-Practice"
            >
              <BrandMark />
            </Link>
            <span className="truncate text-sm font-bold tracking-tight text-[var(--text-primary)]">
              {pageTitle}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Tìm kiếm nhanh (Ctrl K)"
              className="inline-flex h-9 items-center gap-2 rounded-full bg-[var(--bg-surface-muted)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--border-default)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] sm:px-3.5"
            >
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Tìm nhanh</span>
              <kbd className="hidden rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)] sm:inline">
                Ctrl K
              </kbd>
            </button>

            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9 rounded-full md:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu điều hướng"
            >
              <Menu className="h-4 w-4" />
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSignOut}
              loading={signingOut}
              loadingText="Đang thoát..."
              className="hidden h-9 rounded-full px-3.5 md:inline-flex"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Đăng xuất</span>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-4 pb-24 md:px-4 md:pt-5 md:pb-8 lg:px-5">
          <OfflineQueueBanner />
          <div
            className={cn(
              "min-w-0 transition-opacity duration-150",
              isNavigating && "opacity-80"
            )}
          >
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Floating Bottom Pill Dock */}
      <nav
        aria-label="Thanh truy cập nhanh di động"
        className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-full border border-[var(--border-default)] bg-[#FFFFFF]/95 px-2 py-1.5 shadow-[var(--shadow-bento-float)] md:hidden"
      >
        {mobileDockItems.map((item) => {
          const Icon = item.icon;
          const isPending =
            pendingHref !== null &&
            (pendingHref === item.href || pendingHref.startsWith(`${item.href}?`));
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[11px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                item.active
                  ? "bg-[var(--brand-primary)] text-white shadow-sm"
                  : isPending
                    ? "bg-[var(--brand-primary)]/12 text-[var(--brand-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {isPending && !item.active ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
        >
          <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Menu</span>
        </button>
      </nav>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
