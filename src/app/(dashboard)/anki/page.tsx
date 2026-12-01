import { AnkiExportPanel } from "@/components/anki/anki-export-panel";
import { JsonBackupPanel } from "@/components/anki/json-backup-panel";

export default function AnkiPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Xuất Anki &amp; Sao lưu Ngoại tuyến
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Đóng gói bộ thẻ `.apkg` để ôn tập trên điện thoại hoặc tải xuống bản
          sao lưu toàn bộ dữ liệu học tập dạng `.json`.
        </p>
      </div>

      <AnkiExportPanel />
      <JsonBackupPanel />
    </div>
  );
}
