# Quy Chuẩn Thiết Kế Giao Diện (Design System) - K-Practice

## 1. Triết lý thiết kế (UI/UX Philosophy)

**K-Practice** theo đuổi phong cách **Soft Organic Bento Studio** (Academic Focus Studio thế hệ mới): độ tương phản cao, loại bỏ nhiễu thị giác, bo góc mềm dạng Bento và tách phân vùng bằng sắc độ bề mặt (`--bg-surface-muted`) cùng khoảng thở thay vì chồng nhiều khung viền lồng nhau. Hệ thống hỗ trợ đầy đủ **Light Mode** (chuẩn đọc tài liệu ban ngày trên nền ngọc nhạt `#EBF1F4`) và **Dark Mode** (nền tối sâu `#090C11` tối ưu cho SQL Lab và chống mỏi mắt ban đêm).

Bốn nguyên tắc thiết kế bắt buộc:
1. **Thông tin phân cấp rõ ràng:** Dữ liệu đếm ngược, khối Pomodoro 25 phút và bảng kết quả SQL được đặt ở vị trí ưu tiên trên các thẻ Bento `rounded-[22px]`.
2. **An toàn cho công thức & mã nguồn:** Mọi công thức KaTeX và bảng dữ liệu SQL Result Set đều bọc trong khung cuộn ngang độc lập, tuyệt đối không làm tràn hoặc vỡ bố cục trên màn hình hẹp `390px`.
3. **Không gây xao nhãng khi thi:** Chế độ Interleaved CBT Mode (`/cbt/session/*`) ẩn toàn bộ thanh bên, thanh tiêu đề phụ và thanh dock di động, chỉ giữ đồng hồ, lưới số câu và nội dung đề.
4. **Phản hồi trạng thái tức thì:** Mọi thao tác chậm (Render cold start, Gemini OCR lô nhiều trang, SQL Judge) đều có chỉ báo tiến trình minh bạch, chuyển động tôn trọng `prefers-reduced-motion` và giữ bản nháp tự động.

---

## 2. Bảng mã màu Hex & RGBA (Color Palette & CSS Tokens)

### 2.1. Bảng màu nền tảng & Ngữ nghĩa (Light / Dark)

| Token Name | Light Mode | Dark Mode | Vai trò sử dụng |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#EBF1F4` | `#090C11` | Nền trang tổng thể (Canvas dịu mắt) |
| `--bg-surface` | `#FFFFFF` | `#131922` | Thẻ nội dung Bento (`Card`), khung đề thi, thanh nổi |
| `--bg-surface-muted` | `#F2F6F8` | `#1B2432` | Nền vùng phụ, phân vùng con, thanh công cụ, dòng bảng SQL |
| `--bg-glass` | `rgba(255, 255, 255, 0.78)` | `rgba(19, 25, 34, 0.78)` | Thanh tiêu đề nổi và dock di động có `backdrop-blur` |
| `--bg-editorial` | `#0D4F54` | `#0C3B40` | Phân khu điểm nhấn Deep Editorial Teal |
| `--bg-editorial-deep` | `#073438` | `#07272B` | Điểm cuối gradient cho khung giới thiệu & xác thực |
| `--bg-editor` | `#F2F6F8` | `#0D1117` | Nền vùng soạn thảo SQL (Monaco / CodeMirror 6) |
| `--border-default` | `rgba(13, 79, 84, 0.12)` | `rgba(255, 255, 255, 0.09)` | Đường viền mảnh cho thẻ Bento và ô nhập liệu |
| `--border-focus` | `#0F5C62` | `#2DD4BF` | Đường viền khi focus ô nhập liệu hoặc khối Parsons |
| `--text-primary` | `#0B1920` | `#F1F5F9` | Tiêu đề, nội dung đề bài, chữ chính |
| `--text-secondary` | `#425B66` | `#98A9B8` | Nhãn phụ, mô tả thời gian, metadata trang nguồn |
| `--text-muted` | `#647C87` | `#6B7F90` | Văn bản gợi ý (placeholder), chú thích nhỏ |
| `--brand-primary` | `#0F5C62` | `#0D9488` | Màu chủ đạo nút hành động, mục điều hướng đang chọn |
| `--brand-primary-hover` | `#0A4348` | `#0F766E` | Trạng thái di chuột nút hành động chính |
| `--brand-secondary` | `#2563EB` | `#3B82F6` | Nhấn mạnh công cụ học thuật, badge FSRS retention |
| `--brand-accent` | `#EA580C` | `#FB923C` | Điểm nhấn chuỗi học tập, chỉ báo ưu tiên |
| `--status-success` | `#15803D` | `#22C55E` | `Accepted` SQL, câu đúng, checklist `Đạt đầy đủ` |
| `--status-success-bg` | `#DCFCE7` | `#052E16` | Nền tô hàng khớp hoặc thông báo thành công |
| `--status-warning` | `#B45309` | `#F59E0B` | `Partial`, cờ phân vân, hậu kiểm `confidence < 0.85` |
| `--status-warning-bg` | `#FEF3C7` | `#451A03` | Nền cảnh báo Backlog Recovery vừa hoặc câu cần duyệt |
| `--status-danger` | `#B91C1C` | `#EF4444` | `Wrong Answer`, lỗi cú pháp SQL, quá tải `Overload > 1` |
| `--status-danger-bg` | `#FEE2E2` | `#450A0A` | Nền tô dòng/cột sai lệch trong Result Diff Table |
| `--status-info` | `#0369A1` | `#38BDF8` | Trạng thái đang chạy lô OCR, gợi ý Socratic |
| `--status-info-bg` | `#E0F2FE` | `#082F49` | Nền thông báo Cold-Start hoặc trạng thái thông tin |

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
| `caption` | `12px` (`0.75rem`) / `16px` | `500` | Nhãn Taxonomy, số trang nguồn RAG, phím tắt (trên Landing dùng tối thiểu `13px` ở phần đầu trang) |

---

## 4. Quy tắc Khoảng cách, Bo góc & Responsive Breakpoints

### 4.1. Thang khoảng cách (Base 4px)
- Khoảng cách nội bộ nút / badge nhỏ: `4px` (`p-1`), `8px` (`p-2`).
- Khoảng cách giữa các phần tử trong cùng một form/nhóm: `12px` (`gap-3`) đến `16px` (`gap-4`).
- Khoảng cách đệm trong Card Bento: `20px`–`24px` (`p-5 md:p-6`).
- Khoảng cách giữa các khối bố cục lớn: `24px` (`gap-6`).

### 4.2. Bo góc, Đổ bóng & Chuyển động
- **Nút bấm, Input, Select, Badge, Tabs, Thanh tìm kiếm nhanh:** dạng pill (`rounded-full`).
- **Thẻ Bento (`Card`), Trạng thái rỗng (`EmptyState`), Khối phụ:** `rounded-[22px]`.
- **Textarea & Alert:** `rounded-[18px]`.
- **Thanh điều hướng nổi dọc (`Sidebar Rail`), Khung Modal (`Dialog`) & Cổng Auth:** `rounded-[28px]` (Modal `rounded-[24px]`, Hero Container `rounded-[32px]`).
- **Đổ bóng mềm:** `--shadow-bento-card` cho thẻ tĩnh và `--shadow-bento-float` cho thanh điều hướng nổi, hộp thoại và `CommandPalette`.
- **Chuyển động an toàn:** Luôn chỉ định thuộc tính CSS cụ thể (`transition-[background-color,border-color,color,box-shadow,width]`), tuyệt đối không dùng `transition-all`, kèm luật `@media (prefers-reduced-motion: reduce)` trong `globals.css`.

### 4.3. Breakpoints Responsive
- **Mobile (`< 768px`, kiểm thử chuẩn tại `390px`):** Thanh tiêu đề nổi gọn 1 dòng + **Floating Bottom Pill Dock** gồm 5 mục (`Dashboard`, `CBT`, `SQL Lab`, `Tự luận`, `Menu` mở Drawer đủ 9 phân khu) kèm `pb-24` ở `<main>`; mọi màn hình chia đôi xếp chồng dọc; trình soạn thảo SQL tự động dùng **CodeMirror 6**.
- **Tablet (`768px` – `1279px`):** Kích hoạt thanh điều hướng nổi bên trái (mặc định thu gọn `78px`, mở rộng `238px`) và **Monaco Editor** cho SQL Lab; lưới Dashboard hiển thị 2 cột.
- **Desktop (`>= 1280px`, kiểm thử chuẩn tại `1280px` và `1440px`):** Thanh điều hướng nổi dạng pill dọc (`rounded-[28px]`, mặc định `78px` và mở rộng `238px` qua nút tròn ở cạnh phải); màn hình chia đôi 2–3 cột song song tối đa hóa diện tích đọc và viết.

---

## 5. Danh sách Component Cốt lõi

1. **`AppShell`, `SidebarNav` & `CommandPalette`:** Khung điều hướng nổi gồm 9 mục (`Dashboard`, `Môn học`, `Nhập tài liệu`, `Hậu kiểm`, `Trắc nghiệm & CBT`, `Tự luận RAG`, `SQL Lab`, `Xuất Anki`, `Cài đặt`), nút `ThemeToggle`, thanh dock dưới cùng trên mobile, và hộp thoại tìm kiếm nhanh `Ctrl K` truy vấn `GET /api/search?q=...` cùng lối tắt phân khu. Tự động ẩn hoàn toàn khi vào route `/cbt/session/[id]` (Interleaved CBT toàn màn hình).
2. **`ExamCountdownCard` & `PomodoroActionList`:** Hiển thị số ngày còn lại tới `exam_date`, `mastery_score` dạng thanh tiến trình, và danh sách khối hành động Pomodoro 25 phút của ngày hôm nay.
3. **`BacklogRecoveryBanner`:** Thanh cảnh báo xuất hiện khi `Overload Ratio > 1.0`, hiển thị 3 nút tùy chọn xử lý trực tiếp (Tăng quỹ phút / Giảm ngày đệm / Chế độ cốt lõi 80/20).
4. **`IngestionDropzone` & `BatchProgressTracker`:** Vùng kéo-thả tệp (PDF/DOCX/Ảnh/HTML DBLab), nút gọi Google Picker (`drive.file`), danh sách trạng thái từng lô trang kèm bộ đếm cooldown khi gọi Gemini Free API.
5. **`SplitVerifyPanel`:** Khung chia đôi màn hình Hậu kiểm: trái là `SourcePreviewPane` (ảnh gốc hoặc văn bản gốc), phải là `QuestionEditForm` kèm `KatexRenderer` cập nhật trực tiếp từng ký tự.
6. **`KatexRenderer`:** Component dựng Markdown + toán học inline/display bằng KaTeX, có ErrorBoundary bắt lỗi cú pháp LaTeX hiển thị mã thô kèm cảnh báo đỏ thay vì làm sập trang.
7. **`CbtExamWorkspace` & `QuestionNavigatorGrid`:** Giao diện phòng thi toàn màn hình (Interleaved CBT / Mock Exam) gồm thanh đồng hồ đếm ngược, nút gắn cờ phân vân, lưới ô vuông đánh số câu (`chưa làm` / `đã chọn` / `gắn cờ`) và phím tắt `1-4`, `Left/Right`.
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

1. **Loading State (Skeleton):** Không dùng vòng xoay trống toàn trang; dùng khối Skeleton bo tròn `rounded-[16px]` mô phỏng đúng hình dáng Card, bảng Schema hoặc dòng câu hỏi để tránh giật bố cục (CLS).
2. **Empty State (Trạng thái rỗng có định hướng):** Khi chưa có môn học, chưa có câu hỏi cần hậu kiểm hoặc chưa có bài SQL, hiển thị `EmptyState` (`rounded-[22px]`) kèm icon trong khung tròn nền dịu, câu giải thích ngắn và 1 nút hành động chính dạng pill (`rounded-full`).
3. **Error State (Trạng thái lỗi & Phục hồi):** Hiển thị khung viền đỏ nhẹ `rounded-[18px]` nêu rõ nguyên nhân thực tế bằng Tiếng Việt (ví dụ: *"Vượt giới hạn lượt gọi Gemini Free hôm nay"* hoặc *"Câu lệnh SQL vượt quá 3 giây thực thi"*), kèm nút **Thử lại** hoặc hướng dẫn hành động khắc phục (dán thêm API key BYOK).
4. **Cold-Start State (Đặc thù Render Free):** Khi bất kỳ yêu cầu API đầu tiên sau thời gian nghỉ mất hơn `3.000 ms` chưa phản hồi, hiển thị banner dạng pill nổi màu xanh dương nhẹ ở góc trên: *"Đang đánh thức máy chủ Render Free (thường mất 30-50 giây ở lần truy cập đầu). Nội dung bạn đang nhập được giữ an toàn."*
