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
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { cn } from "@/lib/utils";

type PreviewTabId = "fsrs" | "sql" | "cbt" | "rag";

interface StudioPanelConfig {
  id: PreviewTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  statusLabel: string;
  title: string;
  description: string;
  techInfo: string;
  actionLabel: string;
  actionHref: string;
  illustrationSrc: string;
  illustrationAlt: string;
}

const STUDIO_PANELS: StudioPanelConfig[] = [
  {
    id: "fsrs",
    label: "Lịch ôn tập",
    icon: CalendarClock,
    statusLabel: "Sẵn sàng lập lịch học",
    title: "Tạo môn học và ngày thi thực tế của bạn",
    description:
      "Thêm môn học và ngày thi để hệ thống chia thời lượng phiên học hằng ngày và tự động lên lịch nhắc ôn đúng lúc.",
    techInfo:
      "Sử dụng mô hình trí nhớ ngắt quãng FSRS và thuật toán Largest Remainder để phân bổ thời lượng học mỗi ngày.",
    actionLabel: "Thêm môn học đầu tiên",
    actionHref: "/subjects",
    illustrationSrc: "/images/nature/empty-subjects-meadow.png",
    illustrationAlt: "Linh vật thiên nhiên đồng hành trên đồi cỏ xanh",
  },
  {
    id: "sql",
    label: "Thực hành SQL",
    icon: Database,
    statusLabel: "Môi trường chạy cô lập",
    title: "Luyện truy vấn SQL và đối chiếu kết quả từng ô",
    description:
      "Thực hành viết câu lệnh trên cơ sở dữ liệu tách biệt an toàn, xem khác biệt từng ô kết quả và nhận gợi ý từng bước.",
    techInfo:
      "Chạy trên Sandbox MySQL 8.0 riêng cho chế độ DQL, DML, DDL kèm phân tích Diff, ghép khối Parsons và gia sư Socratic 3 nấc.",
    actionLabel: "Mở phòng SQL Lab",
    actionHref: "/sql-lab",
    illustrationSrc: "/images/nature/empty-sql-pond.png",
    illustrationAlt: "Hồ nước pha lê với các hàng đá cuội gọn gàng",
  },
  {
    id: "cbt",
    label: "Trắc nghiệm",
    icon: FileQuestion,
    statusLabel: "Số hóa đề nhanh chóng",
    title: "Tải lên đề cương PDF, Word hoặc ảnh chụp bài giảng",
    description:
      "Tài liệu của bạn được bóc tách thành câu hỏi giữ nguyên công thức toán học, rà soát lại trước khi tạo đề luyện tập.",
    techInfo:
      "Chuyển đổi công thức sang KaTeX (OMML & OCR), hậu kiểm đối chiếu tài liệu gốc và phòng thi Interleaved CBT.",
    actionLabel: "Nhập tài liệu bài giảng",
    actionHref: "/ingest",
    illustrationSrc: "/images/nature/empty-verify-sprout.png",
    illustrationAlt: "Linh vật chồi non soi giọt sương bên bờ suối xanh",
  },
  {
    id: "rag",
    label: "Tự luận",
    icon: FileText,
    statusLabel: "Chấm có dẫn chứng",
    title: "Nạp giáo trình để chấm tự luận trích dẫn trang gốc",
    description:
      "Khi bạn tải giáo trình lên, hệ thống trích xuất và chấm điểm bám sát đúng tài liệu của bạn kèm số trang đối chiếu.",
    techInfo:
      "Tìm kiếm ngữ nghĩa Hybrid Search (FTS + Vector RRF) và chấm Analytic Checklist 3 mức độ có kiểm chứng trích dẫn.",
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
    <div className="rounded-[30px] border border-white/80 bg-[#FFFFFF]/92 p-3.5 shadow-[var(--shadow-bento-float)] sm:p-5">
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
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 text-xs font-semibold text-[var(--text-secondary)]">
                {activePanel.statusLabel}
              </span>
              <InfoTooltip
                title="Chi tiết kỹ thuật"
                content={activePanel.techInfo}
              />
            </div>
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
