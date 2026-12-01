# Quy Chuẩn Thiết Kế Giao Diện (Design System) — K-Practice

## 1. Triết lý thiết kế (UI/UX Philosophy)

**K-Practice** theo đuổi phong cách **Academic Focus Studio** — tối giản, độ tương phản rõ nét, loại bỏ nhiễu thị giác (không hình nền lòe loẹt, không hiệu ứng thừa) để người học duy trì sự tập trung cao khi đọc đề toán học, viết truy vấn SQL hoặc làm bài thi CBT dài. Hệ thống hỗ trợ đầy đủ **Light Mode** (chuẩn đọc tài liệu ban ngày) và **Dark Mode** (tối ưu cho làm SQL Lab ban đêm và chống mỏi mắt).

Bốn nguyên tắc thiết kế bắt buộc:
1. **Thông tin phân cấp rõ ràng:** Dữ liệu đếm ngược, khối Pomodoro 25 phút và bảng kết quả SQL được đặt ở vị trí ưu tiên trên màn hình.
2. **An toàn cho công thức & mã nguồn:** Mọi công thức KaTeX và bảng dữ liệu SQL Result Set đều bọc trong khung cuộn ngang độc lập, tuyệt đối không làm tràn hoặc vỡ bố cục trên màn hình hẹp 390px.
3. **Không gây xao nhãng khi thi:** Chế độ Interleaved CBT Mode ẩn toàn bộ thanh bên (sidebar) và thanh tiêu đề phụ, chỉ giữ đồng hồ, lưới số câu và nội dung đề.
4. **Phản hồi trạng thái tức thì:** Mọi thao tác chậm (Render cold start, Gemini OCR lô nhiều trang, SQL Judge) đều có chỉ báo tiến trình minh bạch và giữ bản nháp tự động.

---

## 2. Bảng mã màu Hex (Color Palette & CSS Tokens)

### 2.1. Bảng màu nền tảng & Ngữ nghĩa (Light / Dark)

| Token Name | Light Mode (Hex) | Dark Mode (Hex) | Vai trò sử dụng |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F8FAFC` | `#0B0F17` | Nền trang tổng thể |
| `--bg-surface` | `#FFFFFF` | `#111827` | Thẻ nội dung (Card), khung đề thi, bảng biểu |
| `--bg-surface-muted` | `#F1F5F9` | `#1E293B` | Nền vùng phụ, thanh công cụ, dòng chẵn bảng SQL |
| `--bg-editor` | `#F8FAFC` | `#0D1117` | Nền vùng soạn thảo SQL (Monaco / CodeMirror 6) |
| `--border-default` | `#E2E8F0` | `#273449` | Đường viền thẻ, đường kẻ ô bảng dữ liệu |
| `--border-focus` | `#2563EB` | `#3B82F6` | Đường viền khi focus ô nhập liệu hoặc khối Parsons |
| `--text-primary` | `#0F172A` | `#F1F5F9` | Tiêu đề, nội dung đề bài, chữ chính |
| `--text-secondary` | `#475569` | `#94A3B8` | Nhãn phụ, mô tả thời gian, metadata trang nguồn |
| `--text-muted` | `#64748B` | `#64748B` | Văn bản gợi ý (placeholder), chú thích nhỏ |
| `--brand-primary` | `#1D4ED8` | `#3B82F6` | Nút hành động chính (Submit Judge, Nộp bài, Duyệt) |
| `--brand-primary-hover` | `#1E40AF` | `#2563EB` | Trạng thái di chuột nút chính |
| `--brand-secondary` | `#0F766E` | `#14B8A6` | Nhấn mạnh công cụ học thuật, FSRS retention badge |
| `--status-success` | `#15803D` | `#22C55E` | `Accepted` SQL, câu đúng, checklist `Đạt đầy đủ` |
| `--status-success-bg` | `#DCFCE7` | `#052E16` | Nền tô hàng khớp hoặc thông báo thành công |
| `--status-warning` | `#B45309` | `#F59E0B` | `Partial`, cờ phân vân, hậu kiểm `confidence < 0.85` |
| `--status-warning-bg` | `#FEF3C7` | `#451A03` | Nền cảnh báo Backlog Recovery vừa hoặc câu cần duyệt |
| `--status-danger` | `#B91C1C` | `#EF4444` | `Wrong Answer`, lỗi cú pháp SQL, quá tải `Overload > 1` |
| `--status-danger-bg` | `#FEE2E2` | `#450A0A` | Nền tô dòng/cột sai lệch trong Result Diff Table |
| `--status-info` | `#0369A1` | `#38BDF8` | Trạng thái đang chạy lô OCR, gợi ý Socratic |

### 2.2. Bảng màu nhận diện 10 nhóm Taxonomy SQL (`db-pshit`)

| Nhóm Taxonomy | Màu nhãn (Light Text / Bg) | Màu nhãn (Dark Text / Bg) |
| :--- | :--- | :--- |
| `01_modification` | `#9A3412` / `#FFEDD5` | `#FDBA74` / `#431407` |
| `02_aggregation` | `#1E40AF` / `#DBEAFE` | `#93C5FD` / `#172554` |
| `03_grouping_having` | `#3730A3` / `#E0E7FF` | `#A5B4FC` / `#1E1B4B` |
| `04_pivoting` | `#6B21A8` / `#F3E8FF` | `#D8B4FE` / `#3B0764` |
| `05_set_operations` | `#0F766E` / `#CCFBF1` | `#5EEAD4` / `#042F2E` |
| `06_relational_division` | `#9F1239` / `#FFE4E6` | `#FDA4AF` / `#4C0519` |
| `07_complex_join` | `#92400E` / `#FEF3C7` | `#FCD34D` / `#451A03` |
| `08_filtering` | `#075985` / `#E0F2FE` | `#7DD3FC` / `#082F49` |
| `09_retrieval` | `#166534` / `#DCFCE7` | `#86EFAC` / `#052E16` |
| `10_complex` | `#334155` / `#E2E8F0` | `#CBD5E1` / `#1E293B` |

### 2.3. Bảng màu mặc định cho Môn học (Subject Color Presets)
Người dùng chọn từ 6 mã màu chuẩn: `#2563EB` (Xanh dương), `#0D9488` (Xanh ngọc), `#7C3AED` (Tím), `#D97706` (Hổ phách), `#DC2626` (Đỏ thẫm), `#4F46E5` (Chàm).

---

## 3. Hệ thống Typography

### 3.1. Bộ font chữ
- **UI & Văn bản học thuật (hỗ trợ đầy đủ dấu Tiếng Việt):** `Inter` (nạp qua `next/font/google`).
- **Code SQL, JSON Schema, Bảng kết quả, Mã bài (`SQL1024`), Đồng hồ đếm ngược:** `JetBrains Mono` (tabular-nums bật mặc định để số không giật khi đồng hồ đếm ngược chạy).
- **Công thức Toán học:** Bộ font chuẩn của **KaTeX** (`KaTeX_Main`, `KaTeX_Math`) nạp từ `katex/dist/katex.min.css`.

### 3.2. Thang kích thước chữ (Type Scale)

| Cấp độ | Kích thước / Line-Height | Weight | Ứng dụng |
| :--- | :--- | :--- | :--- |
| `display` | `30px` (`1.875rem`) / `36px` | `700` | Số ngày đếm ngược kỳ thi lớn trên Dashboard |
| `h1` | `24px` (`1.5rem`) / `32px` | `700` | Tiêu đề trang (`/dashboard`, `/sql-lab`, `/cbt`) |
| `h2` | `18px` (`1.125rem`) / `28px` | `600` | Tiêu đề phân vùng, tên bài tập SQL, câu hỏi đề thi |
| `h3` | `16px` (`1rem`) / `24px` | `600` | Tiêu đề Card, tên bảng trong Schema Explorer |
| `body` | `15px` (`0.9375rem`) / `24px` | `400` | Nội dung câu hỏi trắc nghiệm, tự luận, mô tả bài SQL |
| `code` | `14px` (`0.875rem`) / `22px` | `400` | Truy vấn SQL trong Editor, giá trị ô trong Result Table |
| `caption` | `12px` (`0.75rem`) / `16px` | `500` | Nhãn Taxonomy, số trang nguồn RAG, phím tắt |

---

## 4. Quy tắc Khoảng cách, Bo góc & Responsive Breakpoints

### 4.1. Thang khoảng cách (Base 4px)
- Khoảng cách nội bộ nút / badge nhỏ: `4px` (`p-1`), `8px` (`p-2`).
- Khoảng cách giữa các phần tử trong cùng một form/nhóm: `12px` (`gap-3`) đến `16px` (`gap-4`).
- Khoảng cách đệm trong Card: `16px` trên Mobile, `20px`–`24px` trên Desktop (`p-4 md:p-6`).
- Khoảng cách giữa các khối bố cục lớn: `24px` (`gap-6`).

### 4.2. Bo góc & Đổ bóng
- Nút bấm, Input, Badge, Parsons Block: `6px` (`rounded-md`).
- Card nội dung, Panel chia màn hình, Modal: `10px` (`rounded-lg`).
- Đổ bóng: Dùng đường viền `1px solid var(--border-default)` làm phân tách chính; chỉ dùng đổ bóng nhẹ `0 1px 2px rgba(15, 23, 42, 0.05)` ở Light Mode cho Card nổi và `0 10px 25px rgba(0, 0, 0, 0.25)` cho Modal (như Cổng Feynman hoặc Export Anki).

### 4.3. Breakpoints Responsive
- **Mobile (`< 768px`, kiểm thử chuẩn tại `390px`):** Sidebar thu thành Drawer mở bằng nút menu góc trên trái; mọi màn hình chia đôi (Hậu kiểm, SQL Lab, Tự luận đối chiếu) xếp chồng dọc theo thứ tự Ưu tiên Đề bài/Ảnh -> Vùng nhập liệu -> Kết quả; trình soạn thảo SQL tự động dùng **CodeMirror 6**.
- **Tablet (`768px` – `1279px`):** Kích hoạt **Monaco Editor** cho SQL Lab; lưới Dashboard hiển thị 2 cột.
- **Desktop (`>= 1280px`, kiểm thử chuẩn tại `1280px` và `1440px`):** Sidebar cố định `240px` (có nút thu gọn còn `64px`); màn hình chia đôi 2–3 cột song song tối đa hóa diện tích đọc và viết.

---

## 5. Danh sách Component Cốt lõi

1. **`AppShell` & `SidebarNav`:** Khung điều hướng chính gồm 9 mục (`Dashboard`, `Môn học`, `Nhập tài liệu`, `Hậu kiểm`, `Trắc nghiệm & CBT`, `Tự luận RAG`, `SQL Lab`, `Xuất Anki`, `Cài đặt`) kèm nút chuyển Dark/Light Mode. Tự động ẩn hoàn toàn khi vào route `/cbt/session/[id]` (Interleaved CBT toàn màn hình).
2. **`ExamCountdownCard` & `PomodoroActionList`:** Hiển thị số ngày còn lại tới `exam_date`, `mastery_score` dạng thanh tiến trình, và danh sách khối hành động Pomodoro 25 phút của ngày hôm nay.
3. **`BacklogRecoveryBanner`:** Thanh cảnh báo xuất hiện khi `Overload Ratio > 1.0`, hiển thị 3 nút tùy chọn xử lý trực tiếp (Tăng quỹ phút / Giảm ngày đệm / Chế độ cốt lõi 80/20).
4. **`IngestionDropzone` & `BatchProgressTracker`:** Vùng kéo-thả tệp (PDF/DOCX/Ảnh/HTML DBLab), nút gọi Google Picker (`drive.file`), danh sách trạng thái từng lô trang kèm bộ đếm cooldown khi gọi Gemini Free API.
5. **`SplitVerifyPanel`:** Khung chia đôi màn hình Hậu kiểm: trái là `SourcePreviewPane` (ảnh gốc hoặc văn bản gốc), phải là `QuestionEditForm` kèm `KatexRenderer` cập nhật trực tiếp từng ký tự.
6. **`KatexRenderer`:** Component dựng Markdown + toán học inline/display bằng KaTeX, có ErrorBoundary bắt lỗi cú pháp LaTeX hiển thị mã thô kèm cảnh báo đỏ thay vì làm sập trang.
7. **`CbtExamWorkspace` & `QuestionNavigatorGrid`:** Giao diện phòng thi toàn màn hình (Interleaved CBT / Mock Exam) gồm thanh đồng hồ đếm ngược, nút gắn cờ phân vân, lưới ô vuông đánh số câu (`chưa làm` / `đã chọn` / `gắn cờ`) và phím tắt `1–4`, `Left/Right`.
8. **`EssayChecklistGrader`:** Hiển thị đề tự luận, ô soạn câu trả lời, bảng chấm phân tích 3 mức (`Đạt đầy đủ` / `Đạt một phần` / `Thiếu`) kèm đoạn trích dẫn từ bài làm và liên kết bấm để mở đoạn văn bản gốc trong giáo trình (`chunk_id`, số trang).
9. **`FeynmanGateModal`:** Khung bắt buộc xuất hiện với thẻ leech (`lapses >= 2`) khi trả lời sai: khóa nút mở lời giải, yêu cầu nhập tối thiểu 2 câu giải thích nguyên nhân sai (tối thiểu 40 ký tự), hiển thị nhận xét của AI rồi mới mở khóa đáp án chuẩn.
10. **`SqlLabWorkspace` (gồm `SchemaExplorerSidebar`, `AdaptiveSqlEditor`, `ParsonsSqlBuilder`, `FadedSqlForm`, `ResultDiffTable`, `SocraticHintDrawer`):**
    - `SchemaExplorerSidebar`: Cây bảng, cột, PK/FK và nút xem trước 5 dòng mẫu.
    - `AdaptiveSqlEditor`: Chuyển tự động Monaco (`>= 768px`) / CodeMirror 6 (`< 768px`).
    - `ParsonsSqlBuilder`: Kéo-thả hoặc bấm sắp xếp khối lệnh SQL có đánh số thứ tự và nút đổi vị trí lên/xuống hỗ trợ cảm ứng di động.
    - `ResultDiffTable`: Bảng so sánh 2 chế độ (Xem kết quả thực tế hoặc Đối chiếu Expected vs Actual tô màu xanh/đỏ từng ô sai lệch).
    - `SocraticHintDrawer`: Ngăn kéo bên phải cung cấp gợi ý 3 nấc và chỉ mở nút "Xem lời giải chuẩn" sau nấc 3 hoặc khi đạt `Accepted`.
11. **`AnkiExportModal` & `BackupRestorePanel`:** Cấu hình lọc thẻ xuất `.apkg` với thanh tiến trình đóng gói ngay trên trình duyệt, và nút xuất/nhập bản sao lưu `.json`.

---

## 6. Quy chuẩn 4 Trạng thái Màn hình Bắt buộc

Mọi trang dữ liệu và thành phần bất đồng bộ đều phải cài đặt đủ 4 trạng thái sau:

1. **Loading State (Skeleton):** Không dùng vòng xoay trống toàn trang; dùng khối Skeleton mô phỏng đúng hình dáng Card, bảng Schema hoặc dòng câu hỏi để tránh giật bố cục (CLS).
2. **Empty State (Trạng thái rỗng có định hướng):** Khi chưa có môn học, chưa có câu hỏi cần hậu kiểm hoặc chưa có bài SQL, hiển thị hình minh họa SVG tối giản + câu giải thích ngắn + 1 nút hành động chính rõ ràng (ví dụ: *"Chưa có bài tập SQL nào — Nhập đề HTML DBLab ngay"*).
3. **Error State (Trạng thái lỗi & Phục hồi):** Hiển thị khung viền đỏ nhẹ nêu rõ nguyên nhân thực tế bằng Tiếng Việt (ví dụ: *"Vượt giới hạn lượt gọi Gemini Free hôm nay"* hoặc *"Câu lệnh SQL vượt quá 3 giây thực thi"*), kèm nút **Thử lại** hoặc hướng dẫn hành động khắc phục (dán thêm API key BYOK).
4. **Cold-Start State (Đặc thù Render Free):** Khi bất kỳ yêu cầu API đầu tiên sau thời gian nghỉ mất hơn `3.000 ms` chưa phản hồi, hiển thị banner thông báo màu xanh dương nhẹ ở góc trên: *"Đang đánh thức máy chủ Render Free (thường mất 30–50 giây ở lần truy cập đầu). Nội dung bạn đang nhập được giữ an toàn."*
