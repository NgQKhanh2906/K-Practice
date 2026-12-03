"use client";

import Link from "next/link";
import { ArrowRight, Construction, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface FeatureInDevDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  featureName?: string;
}

/**
 * Hộp thoại thông báo tính năng nạp/hậu kiểm cá nhân đang phát triển và điều hướng sang Tài liệu chung.
 */
export function FeatureInDevDialog({
  open,
  onOpenChange,
  featureName = "Nạp và xử lý tài liệu cá nhân",
}: FeatureInDevDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--status-warning-bg)] text-[var(--status-warning)]">
              <Construction className="h-4 w-4" />
            </span>
            <span>Tính năng đang trong quá trình phát triển</span>
          </DialogTitle>
          <DialogDescription className="pt-2 leading-relaxed">
            Tính năng{" "}
            <strong className="font-semibold text-[var(--text-primary)]">
              {featureName}
            </strong>{" "}
            trên giao diện web hiện đang trong quá trình phát triển. Toàn bộ
            môn học, giáo trình, câu hỏi trắc nghiệm, tự luận và bài tập SQL
            chuẩn đã được biên soạn sẵn trong hệ thống để bạn học ngay.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="mt-4 flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Đóng
          </Button>
          <Link
            href="/materials"
            onClick={() => onOpenChange(false)}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[var(--brand-primary)] px-5 text-sm font-medium text-white shadow-[var(--shadow-brand-pill)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
          >
            <FolderOpen className="h-4 w-4" />
            <span>Đi tới trang Tài liệu chung</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
