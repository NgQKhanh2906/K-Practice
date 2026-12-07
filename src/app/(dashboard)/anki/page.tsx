import { JsonBackupPanel } from "@/components/anki/json-backup-panel";
import { InfoTooltip } from "@/components/ui/info-tooltip";

export default function BackupPage() {
  return (
    <div className="space-y-5 md:space-y-6">
      <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Sao lưu &amp; Khôi phục Dữ liệu (JSON)
              </h1>
              <InfoTooltip
                title="Sao lưu dữ liệu học tập theo tài khoản"
                content="Tải xuống toàn bộ môn học, tài liệu, câu hỏi và lịch ôn FSRS dưới dạng tệp JSON để sao lưu hoặc khôi phục lại khi cần."
              />
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Tải xuống hoặc khôi phục bản sao lưu dữ liệu học tập dạng{" "}
              <code className="font-mono text-xs">.json</code> gắn theo tài
              khoản của bạn.
            </p>
          </div>
        </div>
      </section>

      <JsonBackupPanel />
    </div>
  );
}
