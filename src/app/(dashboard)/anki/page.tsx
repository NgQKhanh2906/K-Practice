import { AnkiExportPanel } from "@/components/anki/anki-export-panel";
import { JsonBackupPanel } from "@/components/anki/json-backup-panel";
import { Badge } from "@/components/ui/badge";

export default function AnkiPage() {
  return (
    <div className="space-y-5 md:space-y-6">
      <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Xuất Anki &amp; Sao lưu Ngoại tuyến
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Đóng gói bộ thẻ <code className="font-mono text-xs">.apkg</code>{" "}
              trực tiếp trên trình duyệt hoặc tải xuống bản sao lưu toàn bộ dữ
              liệu học tập dạng <code className="font-mono text-xs">.json</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Client-side WASM</Badge>
            <Badge variant="info">MathJax Ready</Badge>
          </div>
        </div>
      </section>

      <AnkiExportPanel />
      <JsonBackupPanel />
    </div>
  );
}
