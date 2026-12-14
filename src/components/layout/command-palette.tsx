"use client";

import * as React from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckSquare,
  CornerDownLeft,
  Database,
  FileQuestion,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Loader2,
  Search,
  Settings,
  Shuffle,
  Trophy,
  UploadCloud,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavigationStatus } from "./navigation-progress";

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface RouteShortcut {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  keywords: string;
  icon: LucideIcon;
  badge: string;
}

interface SearchApiResult {
  id: string;
  kind: "subject" | "mcq" | "essay" | "sql" | "document";
  title: string;
  subtitle: string | null;
  href: string;
  badge: string | null;
  subject_name: string | null;
}

interface PaletteRow {
  key: string;
  title: string;
  subtitle: string;
  href: string;
  badge: string;
  icon: LucideIcon;
  group: "route" | "workspace";
}

const ROUTE_SHORTCUTS: RouteShortcut[] = [
  {
    id: "route-dashboard",
    title: "Dashboard",
    subtitle: "Đếm ngược kỳ thi và kế hoạch ôn tập hôm nay",
    href: "/dashboard",
    keywords: "dashboard tong quan lich hoc ke hoach",
    icon: LayoutDashboard,
    badge: "Điều hướng",
  },
  {
    id: "route-subjects",
    title: "Môn học",
    subtitle: "Quản lý môn thi, ngày thi và mục tiêu ghi nhớ",
    href: "/subjects",
    keywords: "mon hoc subjects ngay thi",
    icon: BookOpen,
    badge: "Điều hướng",
  },
  {
    id: "route-materials",
    title: "Kho Tài liệu",
    subtitle: "Tài liệu ôn tập và đề cương dùng chung theo môn học",
    href: "/materials",
    keywords: "kho tai lieu materials tai lieu chung de cuong",
    icon: FolderOpen,
    badge: "Điều hướng",
  },
  {
    id: "route-ingest",
    title: "Nhập tài liệu",
    subtitle: "Số hóa PDF, DOCX, ảnh và đề HTML DBLab",
    href: "/ingest",
    keywords: "nhap tai lieu ingest ocr pdf docx",
    icon: UploadCloud,
    badge: "Điều hướng",
  },
  {
    id: "route-verify",
    title: "Hậu kiểm",
    subtitle: "Duyệt câu hỏi OCR và công thức KaTeX",
    href: "/verify",
    keywords: "hau kiem verify duyet cau hoi",
    icon: CheckSquare,
    badge: "Điều hướng",
  },
  {
    id: "route-quiz",
    title: "Trắc nghiệm & CBT",
    subtitle: "Ngân hàng câu hỏi và tạo đề luyện tập",
    href: "/quiz",
    keywords: "trac nghiem quiz ngan hang de",
    icon: FileQuestion,
    badge: "Điều hướng",
  },
  {
    id: "route-cbt",
    title: "Phòng thi Trộn chương",
    subtitle: "Thi trộn đa chương toàn màn hình không xao nhãng",
    href: "/cbt",
    keywords: "cbt phong thi interleaved tron chuong",
    icon: Shuffle,
    badge: "Luyện thi",
  },
  {
    id: "route-essay",
    title: "Luyện Tự luận",
    subtitle: "Sinh và chấm câu hỏi tự luận đối chiếu giáo trình gốc",
    href: "/essay",
    keywords: "tu luan essay rag feynman checklist",
    icon: FileText,
    badge: "Điều hướng",
  },
  {
    id: "route-sql",
    title: "SQL Lab",
    subtitle: "Thực hành truy vấn và kiểm tra tự động MySQL 8.0",
    href: "/sql-lab",
    keywords: "sql lab mysql sandbox dql dml ddl",
    icon: Database,
    badge: "Điều hướng",
  },
  {
    id: "route-contests",
    title: "Phòng thi Thử",
    subtitle: "Tham gia kỳ thi thử bấm giờ theo cấu trúc chuẩn",
    href: "/contests",
    keywords: "phong thi thu contests ky thi thu bam gio",
    icon: Trophy,
    badge: "Luyện thi",
  },
  {
    id: "route-leaderboard",
    title: "Bảng Xếp hạng",
    subtitle: "Theo dõi thứ hạng và điểm số các kỳ thi thử",
    href: "/leaderboard",
    keywords: "bang xep hang leaderboard thu hang diem so",
    icon: Award,
    badge: "Xếp hạng",
  },
  {
    id: "route-settings",
    title: "Cài đặt",
    subtitle: "Quỹ phút mỗi ngày và khóa Gemini API BYOK",
    href: "/settings",
    keywords: "cai dat settings byok gemini api key",
    icon: Settings,
    badge: "Điều hướng",
  },
];

function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function getKindIcon(kind: SearchApiResult["kind"]): LucideIcon {
  switch (kind) {
    case "subject":
      return BookOpen;
    case "mcq":
      return FileQuestion;
    case "essay":
      return FileText;
    case "sql":
      return Database;
    case "document":
      return UploadCloud;
    default:
      return Search;
  }
}

function getKindLabel(kind: SearchApiResult["kind"]): string {
  switch (kind) {
    case "subject":
      return "Môn học";
    case "mcq":
      return "Trắc nghiệm";
    case "essay":
      return "Tự luận";
    case "sql":
      return "SQL Lab";
    case "document":
      return "Tài liệu";
    default:
      return "Kết quả";
  }
}

function CommandPaletteDialog({ onClose }: { onClose: () => void }) {
  const { navigate } = useNavigationStatus();
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = React.useState("");
  const [remoteResults, setRemoteResults] = React.useState<SearchApiResult[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [activeIndex, setActiveIndex] = React.useState(0);

  React.useEffect(() => {
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(focusTimer);
  }, []);

  React.useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }

    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&limit=12`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          setRemoteResults([]);
          if (res.status !== 401) {
            setSearchError("Không thể tìm kiếm học liệu lúc này.");
          }
          return;
        }
        const payload = (await res.json()) as {
          data?: { results?: SearchApiResult[] };
        };
        const items = Array.isArray(payload?.data?.results)
          ? payload.data.results
          : [];
        setRemoteResults(items);
        setActiveIndex(0);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setRemoteResults([]);
        setSearchError("Kết nối tìm kiếm bị gián đoạn.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 200);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = e.target.value;
    setQuery(nextValue);
    setActiveIndex(0);
    if (!nextValue.trim()) {
      setRemoteResults([]);
      setLoading(false);
      setSearchError(null);
    } else {
      setLoading(true);
      setSearchError(null);
    }
  };

  const filteredRoutes = React.useMemo<PaletteRow[]>(() => {
    const normalizedQuery = normalizeForMatch(query);
    const list = normalizedQuery
      ? ROUTE_SHORTCUTS.filter((item) => {
          const hay = normalizeForMatch(
            `${item.title} ${item.subtitle} ${item.keywords}`
          );
          return hay.includes(normalizedQuery);
        })
      : ROUTE_SHORTCUTS;

    return list.map((item) => ({
      key: item.id,
      title: item.title,
      subtitle: item.subtitle,
      href: item.href,
      badge: item.badge,
      icon: item.icon,
      group: "route",
    }));
  }, [query]);

  const workspaceRows = React.useMemo<PaletteRow[]>(() => {
    if (!query.trim()) return [];
    return remoteResults.map((item) => ({
      key: `${item.kind}-${item.id}`,
      title: item.title,
      subtitle:
        item.subtitle ||
        (item.subject_name ? `Môn: ${item.subject_name}` : getKindLabel(item.kind)),
      href: item.href,
      badge: item.badge || getKindLabel(item.kind),
      icon: getKindIcon(item.kind),
      group: "workspace",
    }));
  }, [query, remoteResults]);

  const allRows = React.useMemo(
    () => [...workspaceRows, ...filteredRoutes],
    [workspaceRows, filteredRoutes]
  );

  const safeActiveIndex =
    allRows.length > 0 ? Math.min(activeIndex, allRows.length - 1) : 0;

  const navigateTo = React.useCallback(
    (href: string) => {
      onClose();
      navigate(href);
    },
    [navigate, onClose]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (allRows.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((safeActiveIndex + 1) % allRows.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((safeActiveIndex - 1 + allRows.length) % allRows.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = allRows[safeActiveIndex] ?? allRows[0];
      if (target) {
        navigateTo(target.href);
      }
    }
  };

  const hasQuery = query.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-3 pt-16 sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm nhanh không gian học tập"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-[26px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-bento-float)]">
        <div className="flex items-center gap-3 border-b border-[var(--border-default)] px-4 py-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4" aria-hidden="true" />
            )}
          </div>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={handleQueryChange}
            placeholder="Tìm môn học, câu hỏi, bài SQL, tài liệu hoặc đi tới trang..."
            aria-label="Từ khóa tìm kiếm nhanh"
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm nhanh"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--border-default)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto p-3">
          {searchError && (
            <p className="mb-2 rounded-[16px] bg-[var(--status-warning-bg)] px-3.5 py-2 text-xs text-[var(--status-warning)]">
              {searchError}
            </p>
          )}

          {hasQuery && workspaceRows.length > 0 && (
            <div className="mb-3">
              <p className="px-3 pb-1.5 text-xs font-semibold text-[var(--text-muted)]">
                Học liệu trong không gian của bạn
              </p>
              <div className="space-y-1">
                {workspaceRows.map((row, index) => {
                  const Icon = row.icon;
                  const isSelected = safeActiveIndex === index;
                  return (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => navigateTo(row.href)}
                      onMouseEnter={() => setActiveIndex(index)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-[18px] px-3 py-2.5 text-left transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                        isSelected
                          ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                          : "hover:bg-[var(--bg-surface-muted)]/70"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--brand-primary)] shadow-xs">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                            {row.title}
                          </p>
                          <p className="truncate text-xs text-[var(--text-secondary)]">
                            {row.subtitle}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
                        {row.badge}
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {filteredRoutes.length > 0 && (
            <div>
              <p className="px-3 pb-1.5 text-xs font-semibold text-[var(--text-muted)]">
                {hasQuery ? "Lối tắt phân khu" : "Đi tới nhanh"}
              </p>
              <div className="space-y-1">
                {filteredRoutes.map((row, routeIdx) => {
                  const Icon = row.icon;
                  const globalIndex = workspaceRows.length + routeIdx;
                  const isSelected = safeActiveIndex === globalIndex;
                  return (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => navigateTo(row.href)}
                      onMouseEnter={() => setActiveIndex(globalIndex)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-[18px] px-3 py-2.5 text-left transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                        isSelected
                          ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                          : "hover:bg-[var(--bg-surface-muted)]/70"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                            {row.title}
                          </p>
                          <p className="truncate text-xs text-[var(--text-secondary)]">
                            {row.subtitle}
                          </p>
                        </div>
                      </div>
                      <span className="hidden shrink-0 items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] sm:inline-flex">
                        {row.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {allRows.length === 0 && !loading && (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Không tìm thấy kết quả phù hợp
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Thử tìm theo tên môn học, từ khóa câu hỏi hoặc tên màn hình.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)] bg-[var(--bg-surface-muted)]/70 px-4 py-2.5 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px]">
                Enter
              </kbd>
              Mở mục chọn
            </span>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
              Mũi tên lên/xuống để di chuyển
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px]">
              Esc
            </kbd>
            Đóng
          </span>
        </div>
      </div>
    </div>
  );
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  if (!open) return null;
  return <CommandPaletteDialog onClose={() => onOpenChange(false)} />;
}
