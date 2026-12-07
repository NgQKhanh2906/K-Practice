# Thiết kế: Học liệu Tự luận Hệ điều hành (Global), Bộ hiển thị Trực quan OS & Gia sư AI

## 1. Mục tiêu
- Phân tích toàn bộ tài liệu môn **Hệ điều hành** trong `materials/Hệ điều hành/` (tệp PDF 54 trang chia 4 mức điểm `1, 2, 3, 4 điểm` và tệp Word `ÔN TẬP HỆ ĐIỀU HÀNH.docx` 4 chương + 6 hình ảnh nhúng) thành kho câu hỏi tự luận chuẩn hóa toàn cục (`isSystem = true`).
- Gộp thông minh hai nguồn: lấy khung 4 mức điểm từ PDF làm chuẩn, hợp nhất các ý giải thích/bổ sung hay từ Word (`source_origin: "merged"`), và thêm toàn bộ câu hỏi chỉ có trong Word thành nhóm riêng (`source_origin: "word"`) gắn nhãn `Bổ sung (Word)` kèm mức điểm ước lượng.
- Hiển thị câu trả lời trực quan tối ưu cho ôn thi tự luận Hệ điều hành: làm nổi bật ý trọng tâm (`**in đậm**`, `==tô sáng==`, khung `Ý cốt lõi ăn điểm`), bảng Markdown GFM, Custom React SVG chuyên biệt OS, sơ đồ Mermaid nạp lười phía client, và khung code có số dòng + tô màu cú pháp + nút Copy.
- Nâng cấp trực tiếp `/essay` với 2 chế độ chuyển đổi nhanh (**Học Hỏi - Đáp trực quan** và **Tự viết & Chấm AI Checklist**) và tích hợp Trợ lý Gia sư AI theo từng câu hỏi (`@google/genai` + `gemini-3.8-flash`).

## 2. Kiến trúc & Ranh giới

### 2.1. Mở rộng Schema JSON Tự luận (Tương thích ngược)
Bổ sung các trường tùy chọn vào `EssayContent` (`src/lib/db/schema.ts`) và `curatedEssayItemSchema` (`src/lib/materials/compiler.ts`):
- `point_tier?: 1 | 2 | 3 | 4 | null`
- `question_code?: string | null` (VD: `"1.1"`, `"2.7a"`, `"3.11"`, `"4.6"`, `"BS-1"`)
- `source_origin?: "pdf" | "word" | "merged" | null`
- `chapter?: string | null`
- `key_takeaways?: string[]`
- `source_page?: number | null`

### 2.2. Bộ hiển thị Trực quan Lai (`src/components/shared/`)
- `katex-renderer.tsx`: Bật `remark-gfm`, plugin inline `remarkHighlightMark` cho `==text==`, Callout học thuật (`[!IMPORTANT]`, `[!TIP]`, `[!NOTE]`, `[!WARNING]`), và định tuyến fenced code blocks:
  - `os-visual` -> `OsVisualBlock` (`gantt`, `page_replacement`, `address_translation`, `memory_layout`, `file_allocation`)
  - `mermaid` -> `MermaidBlock` (nạp động `mermaid` client-only `ssr: false`, cấu hình Pure Light Mode)
  - code ngôn ngữ khác (`c`, `cpp`, `pseudocode`, `sql`, ...) -> `CodeBlock` (số dòng, tô màu cú pháp nhẹ, nút sao chép).

### 2.3. Nâng cấp `/essay` & Gia sư AI (`/api/essay/tutor`)
- Bộ lọc theo Môn học, Chip Mức điểm (`Tất cả`, `1 điểm`, `2 điểm`, `3 điểm`, `4 điểm`, `Bổ sung Word`), Chương/Chủ đề và tìm kiếm; sắp xếp theo thứ tự tự nhiên mã câu.
- Chế độ **Học Hỏi - Đáp trực quan**: Khung `Ý cốt lõi ăn điểm`, nút Hiện/Ẩn đáp án (Active Recall) + công tắc Luôn hiện đáp án, điều hướng Câu trước/Câu sau, nút tự đánh giá FSRS trực tiếp (`POST /api/fsrs/review`).
- Chế độ **Tự viết & Chấm AI Checklist**: Giữ nguyên toàn bộ luồng gõ bài, lưu nháp, chấm 3 mức và Cổng Feynman.
- `POST /api/essay/tutor`: Dùng `@google/genai` với `gemini-3.8-flash` (ưu tiên `interactions.create`, fallback sang `models.generateContent` nếu endpoint chưa bật Interactions API), xoay vòng khóa BYOK/server qua `runWithGeminiRotation`.

## 3. Đồng bộ Global Catalog
- Cấu hình `materials/Hệ điều hành/_subject.json` (`code: "INT1319"`, `color: "#D97706"`, `skip_auto_extract_items: true` khi đã có `*.items.json`).
- Biên soạn 5 tệp `hdh-1-diem.items.json`, `hdh-2-diem.items.json`, `hdh-3-diem.items.json`, `hdh-4-diem.items.json`, `hdh-bo-sung-word.items.json`.
- Biên dịch ra `materials/.compiled/he-dieu-hanh/` và đồng bộ vào DB cục bộ (`.env.local`) với `isSystem = true`.
