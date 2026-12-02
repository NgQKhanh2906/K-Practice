"use client";

import * as React from "react";
import {
  BookMarked,
  CalendarClock,
  CheckCircle2,
  Clock,
  Database,
  FileQuestion,
  FileText,
  Flame,
  XCircle,
} from "lucide-react";
import { SusunPillRail } from "@/components/nature/susun-card";
import { cn } from "@/lib/utils";

type PreviewTabId = "fsrs" | "sql" | "cbt" | "rag";

interface PreviewTab {
  id: PreviewTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PREVIEW_TABS: PreviewTab[] = [
  { id: "fsrs", label: "Lịch FSRS", icon: CalendarClock },
  { id: "sql", label: "SQL Diff", icon: Database },
  { id: "cbt", label: "KaTeX CBT", icon: FileQuestion },
  { id: "rag", label: "RAG Checklist", icon: FileText },
];

const FSRS_SUBJECTS = [
  {
    index: "01",
    name: "Cơ sở dữ liệu (PTIT)",
    daysLeft: "10 ngày",
    target: "R_target 95%",
    units: "4 phiên 25 phút",
    accent: "bg-[var(--brand-sky)]",
    progress: 72,
  },
  {
    index: "02",
    name: "Mạng máy tính",
    daysLeft: "21 ngày",
    target: "R_target 90%",
    units: "2 phiên 25 phút",
    accent: "bg-[var(--brand-meadow)]",
    progress: 58,
  },
  {
    index: "03",
    name: "Toán rời rạc 2",
    daysLeft: "35 ngày",
    target: "R_target 90%",
    units: "2 phiên 25 phút",
    accent: "bg-[var(--brand-primary)]",
    progress: 81,
  },
];

const CBT_OPTIONS = [
  "Mọi đỉnh của đồ thị G đều có bậc chẵn",
  "Có đúng 2 đỉnh bậc lẻ và các đỉnh còn lại bậc chẵn",
  "Tổng bậc của mọi đỉnh trong G bằng 2 lần số cạnh",
  "Mỗi đỉnh v có bậc lớn hơn hoặc bằng một nửa số đỉnh",
];

export function BentoHeroShowcase() {
  const [activeTab, setActiveTab] = React.useState<PreviewTabId>("fsrs");
  const [selectedOption, setSelectedOption] = React.useState<number>(0);

  return (
    <div className="rounded-[30px] border border-white/80 bg-[var(--bg-glass)] p-3.5 shadow-[var(--shadow-bento-float)] backdrop-blur-md sm:p-5">
      <SusunPillRail
        role="tablist"
        aria-label="Xem trước tính năng K-Practice"
        className="w-full"
      >
        {PREVIEW_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-[13px] font-semibold transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                active
                  ? "bg-[var(--brand-primary)] text-white shadow-sm"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </SusunPillRail>

      <div className="mt-3.5 rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-bento-card)] sm:p-5">
        {activeTab === "fsrs" && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Flame
                  className="h-4 w-4 text-[var(--brand-coral)]"
                  aria-hidden="true"
                />
                <span>Lịch ôn tập thích ứng hôm nay</span>
              </div>
              <span className="rounded-full bg-[var(--bg-surface-meadow)] px-3 py-1 font-mono text-[13px] font-semibold text-[var(--status-success)]">
                Quỹ 200 phút | 0.85x tải
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {FSRS_SUBJECTS.map((subj) => (
                <div
                  key={subj.index}
                  className="rounded-[20px] bg-[var(--bg-surface-muted)] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--bg-surface)] font-mono text-[13px] font-bold text-[var(--brand-primary)] shadow-sm">
                      {subj.index}
                    </span>
                    <span className="font-mono text-[13px] font-bold text-[var(--text-primary)]">
                      {subj.daysLeft}
                    </span>
                  </div>
                  <p className="mt-2.5 truncate text-sm font-bold text-[var(--text-primary)]">
                    {subj.name}
                  </p>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className={cn("h-full rounded-full", subj.accent)}
                      style={{ width: `${subj.progress}%` }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[13px] text-[var(--text-secondary)]">
                    <span>{subj.units}</span>
                    <span className="font-mono">{subj.target}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "sql" && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-[var(--text-primary)]">
                SQL-DEMO-003: Tổng doanh thu khách hàng
              </span>
              <span
                className="rounded-full px-3 py-1 font-mono text-[13px] font-semibold"
                style={{
                  backgroundColor: "var(--tax-02-aggregation-bg)",
                  color: "var(--tax-02-aggregation-text)",
                }}
              >
                02_aggregation
              </span>
            </div>

            <div className="overflow-x-auto rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-editor)] p-3.5 font-mono text-[13px] leading-6 text-[var(--text-primary)]">
              <pre className="whitespace-pre">
                {`SELECT c.customer_id, c.full_name,
  COALESCE(SUM(CASE WHEN o.status = 'COMPLETED'
    THEN o.total_amount ELSE 0 END), 0) AS total_revenue
FROM customers c
LEFT JOIN orders o ON c.customer_id = o.customer_id
GROUP BY c.customer_id, c.full_name;`}
              </pre>
            </div>

            <div className="overflow-x-auto rounded-[18px] bg-[var(--bg-surface-muted)] p-3">
              <table className="w-full min-w-[320px] text-left text-[13px]">
                <thead>
                  <tr className="text-[var(--text-secondary)]">
                    <th className="px-2.5 py-1.5 font-semibold">customer_id</th>
                    <th className="px-2.5 py-1.5 font-semibold">full_name</th>
                    <th className="px-2.5 py-1.5 font-semibold">total_revenue</th>
                    <th className="px-2.5 py-1.5 font-semibold">Đối chiếu</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  <tr className="bg-[var(--status-success-bg)]/80 text-[var(--text-primary)]">
                    <td className="px-2.5 py-1.5">1</td>
                    <td className="px-2.5 py-1.5 font-sans">Nguyen Van An</td>
                    <td className="px-2.5 py-1.5">750000.00</td>
                    <td className="px-2.5 py-1.5 font-sans font-semibold text-[var(--status-success)]">
                      Khớp
                    </td>
                  </tr>
                  <tr className="bg-[var(--status-danger-bg)]/80 text-[var(--text-primary)]">
                    <td className="px-2.5 py-1.5">3</td>
                    <td className="px-2.5 py-1.5 font-sans">Le Hoang Cuong</td>
                    <td className="px-2.5 py-1.5">NULL (Cần 0.00)</td>
                    <td className="px-2.5 py-1.5 font-sans font-semibold text-[var(--status-danger)]">
                      Sai lệch
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "cbt" && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 text-[13px] font-semibold text-[var(--text-secondary)]">
                Câu 12/40 | Đồ thị Euler
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-sun)] px-3 py-1 font-mono text-[13px] font-semibold text-[var(--brand-sun)]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                44:18
              </span>
            </div>

            <p className="text-sm font-semibold leading-6 text-[var(--text-primary)]">
              Cho đồ thị vô hướng liên thông{" "}
              <span className="rounded-md bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[13px]">
                G = (V, E)
              </span>{" "}
              với{" "}
              <span className="rounded-md bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[13px]">
                |V| = 7
              </span>
              . Điều kiện cần và đủ để G có chu trình Euler là gì?
            </p>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CBT_OPTIONS.map((option, idx) => {
                const chosen = selectedOption === idx;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setSelectedOption(idx)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-[18px] px-3.5 py-2.5 text-left text-[13px] transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                      chosen
                        ? "bg-[var(--brand-primary)] text-white shadow-sm"
                        : "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] hover:bg-[var(--border-default)]"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[13px] font-bold",
                        chosen
                          ? "bg-white/20 text-white"
                          : "bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                      )}
                    >
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span className="min-w-0 flex-1">{option}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === "rag" && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-[var(--text-primary)]">
                Phân tích 4 tính chất ACID trong giao dịch
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 text-[13px] font-semibold text-[var(--brand-primary)]">
                <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
                Trang 42
              </span>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-start gap-2.5 rounded-[18px] bg-[var(--status-success-bg)]/80 p-3 text-[13px] text-[var(--text-primary)]">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success)]"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--status-success)]">
                    Đạt đầy đủ: Atomicity &amp; Rollback
                  </p>
                  <p className="mt-0.5 text-[var(--text-secondary)]">
                    Trích bài làm: hoàn lại tiền nếu bước cộng tài khoản đích lỗi.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-[18px] bg-[var(--status-warning-bg)]/85 p-3 text-[13px] text-[var(--text-primary)]">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--status-warning)]">
                    Đạt một phần: Isolation (Cô lập)
                  </p>
                  <p className="mt-0.5 text-[var(--text-secondary)]">
                    Cần nêu thêm nguy cơ Dirty Read và Lost Update khi chạy đồng thời.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-[18px] bg-[var(--status-danger-bg)]/80 p-3 text-[13px] text-[var(--text-primary)]">
                <XCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--status-danger)]">
                    Thiếu: Durability (Redo Log)
                  </p>
                  <p className="mt-0.5 text-[var(--text-secondary)]">
                    Chưa đề cập cơ chế ghi bền vững sau khi Commit khi sập nguồn.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
