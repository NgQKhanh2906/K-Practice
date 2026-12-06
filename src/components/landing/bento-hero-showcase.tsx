"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  Database,
  FileQuestion,
  FileText,
} from "lucide-react";
import { SusunPillRail } from "@/components/nature/susun-card";
import { cn } from "@/lib/utils";

type PreviewTabId = "fsrs" | "sql" | "cbt" | "rag";

interface StudioPanelConfig {
  id: PreviewTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  statusLabel: string;
  title: string;
  description: string;
  actionLabel: string;
  actionHref: string;
  illustrationSrc: string;
  illustrationAlt: string;
}

const STUDIO_PANELS: StudioPanelConfig[] = [
  {
    id: "fsrs",
    label: "Lịch FSRS",
    icon: CalendarClock,
    statusLabel: "Kho môn học đang trống",
    title: "Tạo môn học và ngày thi thực tế của bạn",
    description:
      "Hệ thống chưa có môn học nào. Hãy thêm môn học và ngày thi để lập lịch phân bổ Pomodoro và ngưỡng ghi nhớ FSRS tự động.",
    actionLabel: "Thêm môn học đầu tiên",
    actionHref: "/subjects",
    illustrationSrc: "/images/nature/empty-subjects-meadow.png",
    illustrationAlt: "Linh vật thiên nhiên đồng hành trên đồi cỏ xanh",
  },
  {
    id: "sql",
    label: "SQL Lab",
    icon: Database,
    statusLabel: "Kho bài SQL đang trống",
    title: "Nhập đề bài SQL hoặc tệp .html DBLab của bạn",
    description:
      "Phòng Lab MySQL 8.0 tách biệt hoàn toàn dữ liệu cá nhân. Tải tệp đề bài lên để chấm tự động theo 3 chế độ DQL, DML và DDL.",
    actionLabel: "Mở phòng SQL Lab",
    actionHref: "/sql-lab",
    illustrationSrc: "/images/nature/empty-sql-pond.png",
    illustrationAlt: "Hồ nước pha lê với các hàng đá cuội gọn gàng",
  },
  {
    id: "cbt",
    label: "Trắc nghiệm CBT",
    icon: FileQuestion,
    statusLabel: "Kho đề thi đang trống",
    title: "Số hóa đề cương PDF, DOCX hoặc ảnh chụp bài giảng",
    description:
      "Chưa có câu hỏi nào trong ngân hàng. Tải tài liệu của bạn lên để bóc tách công thức KaTeX, hậu kiểm và tạo đề thi CBT.",
    actionLabel: "Nhập tài liệu bài giảng",
    actionHref: "/ingest",
    illustrationSrc: "/images/nature/empty-verify-sprout.png",
    illustrationAlt: "Linh vật chồi non soi giọt sương bên bờ suối xanh",
  },
  {
    id: "rag",
    label: "Tự luận RAG",
    icon: FileText,
    statusLabel: "Kho giáo trình RAG đang trống",
    title: "Nạp giáo trình để chấm tự luận trích dẫn trang gốc",
    description:
      "Khi bạn tải giáo trình lên, hệ thống chỉ trích xuất và đối chiếu trực tiếp trên đúng tài liệu của bạn, không dùng nội dung mẫu bịa sẵn.",
    actionLabel: "Mở không gian Tự luận",
    actionHref: "/essay",
    illustrationSrc: "/images/nature/empty-subjects-meadow.png",
    illustrationAlt: "Linh vật thiên nhiên đồng hành cùng sổ ghi chú",
  },
];

export function BentoHeroShowcase() {
  const [activeTab, setActiveTab] = React.useState<PreviewTabId>("fsrs");
  const activePanel =
    STUDIO_PANELS.find((panel) => panel.id === activeTab) ?? STUDIO_PANELS[0];

  return (
    <div className="rounded-[30px] border border-white/80 bg-[var(--bg-glass)] p-3.5 shadow-[var(--shadow-bento-float)] backdrop-blur-md sm:p-5">
      <SusunPillRail
        role="tablist"
        aria-label="Không gian học tập K-Practice"
        className="grid w-full grid-cols-2 sm:flex sm:flex-wrap"
      >
        {STUDIO_PANELS.map((tab) => {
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
                "inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2.5 text-[13px] font-semibold transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] sm:flex-1 sm:py-2",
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

      <div className="mt-3.5 rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] sm:p-6">
        <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-12">
          <div className="relative mx-auto aspect-[4/3] w-full max-w-[260px] overflow-hidden rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] shadow-sm md:col-span-4">
            <Image
              src={activePanel.illustrationSrc}
              alt={activePanel.illustrationAlt}
              fill
              sizes="(max-width: 768px) 260px, 240px"
              className="object-cover"
            />
          </div>

          <div className="space-y-3 text-left md:col-span-8">
            <span className="inline-flex items-center rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 text-xs font-semibold text-[var(--text-secondary)]">
              {activePanel.statusLabel}
            </span>
            <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl">
              {activePanel.title}
            </h2>
            <p className="text-sm leading-6 text-[var(--text-secondary)]">
              {activePanel.description}
            </p>
            <div className="pt-1">
              <Link
                href={activePanel.actionHref}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--brand-primary)] px-5 text-sm font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color,transform] duration-150 hover:bg-[var(--brand-primary-hover)] active:scale-[0.98]"
              >
                <span>{activePanel.actionLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
