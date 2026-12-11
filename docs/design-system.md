# Quy Chuẩn Thiết Kế Giao Diện (Design System) - K-Practice

## 1. Triết lý thiết kế: Susun-Susun Nature Studio (Pure Light Mode)

**K-Practice** theo đuổi ngôn ngữ **Susun-Susun Shapes** kết hợp **Soft Nature Illustrated**: các khối nội dung xếp tầng mượt mà với bo góc sâu (`24px–36px`), nhãn tab gài nổi có góc cắt lõm ngược (`inverted concave fillet`), hốc nút hành động đục góc dưới-phải và bảng màu thiên nhiên ban ngày tươi sáng (bầu trời xanh trong, mây trắng kem, rặng núi lam-ngọc, đồng cỏ xanh non và nắng vàng ấm).

Hệ thống vận hành **100% Pure Light Mode** (gỡ bỏ hoàn toàn Dark Mode để tối ưu hiệu năng và độ nhất quán) theo mô hình **Phân tầng 3 cấp độ (3-Tier Focus Architecture)**:
1. **Tầng 1 — Full Showcase & Ambient Nature** (`/`, `/login`, `/register`, `/dashboard`, `AppShell`, `EmptyState`): Áp dụng trọn vẹn khối Susun-Susun cắt lõm, tranh minh họa AI thiên nhiên và lớp chuyển động SVG/CSS siêu nhẹ (`transform`/`opacity`, tôn trọng `prefers-reduced-motion`).
2. **Tầng 2 — Clean Susun-Susun Workspace** (`/subjects`, `/subjects/[slug]`, `/materials`, `/ingest`, `/quiz`, `/cbt`, `/essay`, `/sql-lab`, `/contests`, `/leaderboard`, `/settings`): Thừa hưởng bảng màu mới, bộ chữ mềm mại, thẻ Susun-Susun gọn sạch và Empty State thiên nhiên.
3. **Tầng 3 — Zero-Distraction Focus** (`/cbt/session/[id]`, `/verify`, `/sql-lab/[id]`): Chỉ giữ bảng màu dịu mắt độ tương phản cao và bo góc mềm; ẩn hoàn toàn tranh nền và chuyển động trang trí để đảm bảo tập trung tuyệt đối cho công thức KaTeX và mã SQL.

Bốn nguyên tắc kỹ thuật bắt buộc:
1. **Thông tin phân cấp rõ ràng:** Đếm ngược kỳ thi, khối Pomodoro 25 phút và bảng kết quả SQL luôn nằm ở vùng ưu tiên trên thẻ Susun-Susun.
2. **An toàn cho công thức & mã nguồn:** Mọi công thức `.katex-display` và bảng dữ liệu SQL Result Set đều bọc trong khung cuộn ngang độc lập, không tràn vỡ trên màn hình `390px`.
3. **Không gây xao nhãng khi thi:** Chế độ Interleaved CBT (`/cbt/session/*`) ẩn toàn bộ `SidebarNav`, thanh tiêu đề phụ và thanh dock di động.
4. **Phản hồi trạng thái tức thì:** Mọi thao tác chậm đều có chỉ báo tiến trình minh bạch, chuyển động dùng thuộc tính CSS tường minh (không dùng `transition-all`) và tự tắt khi bật `prefers-reduced-motion`.

---

## 2. Bảng mã màu Pure Light Mode (CSS Tokens — `src/app/globals.css`)

### 2.1. Bảng màu nền tảng & Ngữ nghĩa

| Token Name | Giá trị Hex / RGBA | Vai trò sử dụng |
| :--- | :--- | :--- |
| `--bg-canvas` | `#EAF4FB` | Nền bầu trời sương dịu tổng thể |
| `--bg-canvas-sky` | `#D7ECFA` | Điểm sắc bầu trời vùng Hero / Auth |
| `--bg-canvas-meadow` | `#EBF6E6` | Điểm chuyển sắc dịu về đồng cỏ |
| `--bg-surface` | `#FFFFFF` | Thẻ nội dung Susun-Susun trắng mây |
| `--bg-surface-muted` | `#E4F1FA` | Phân vùng phụ xanh trời nhạt, dòng bảng, thanh tìm nhanh |
| `--bg-surface-meadow` | `#E7F5DF` | Nền cỏ non cho tiến độ đạt chuẩn / phiên hoàn thành |
| `--bg-surface-sun` | `#FEF6D8` | Nền nắng vàng ấm cho chỉ báo nổi bật |
| `--bg-glass` | `rgba(255, 255, 255, 0.86)` | Thanh tiêu đề nổi và dock di động có `backdrop-blur-md` |
| `--bg-editorial` | `#1D5F6E` | Sắc núi lam-ngọc sâu cho phân khu nhấn & Auth panel |
| `--bg-editorial-deep` | `#13424E` | Điểm cuối gradient khối Editorial |
| `--bg-editor` | `#F5FAFD` | Nền trình soạn thảo SQL sáng sạch (CodeMirror 6) |
| `--border-default` | `rgba(29, 95, 110, 0.14)` | Đường viền mảnh hài hòa khối Susun-Susun |
| `--border-strong` | `rgba(29, 95, 110, 0.24)` | Viền nổi cho Empty State và thẻ tương tác |
| `--border-focus` | `#1C7BB7` | Đường viền focus xanh bầu trời |
| `--text-primary` | `#0F2938` | Tiêu đề, nội dung đề bài, chữ chính (> 13:1 trên nền trắng) |
| `--text-secondary` | `#395B6E` | Nhãn phụ, mô tả thời gian, metadata trang nguồn |
| `--text-muted` | `#577688` | Placeholder, chú thích nhỏ (đạt chuẩn WCAG AA ~4.7:1) |
| `--brand-primary` | `#1B6B74` | Màu chủ đạo nút hành động, mục điều hướng đang chọn |
| `--brand-primary-hover` | `#14535B` | Trạng thái di chuột nút hành động chính |
| `--brand-sky` (`--brand-secondary`) | `#257EC2` | Điểm nhấn xanh trời học thuật, badge FSRS |
| `--brand-meadow` | `#3F9142` | Điểm nhấn xanh đồng cỏ (thanh tiến độ, trạng thái hoàn thành) |
| `--brand-sun` | `#B87D04` | Chữ/icon nắng vàng trên nền sáng |
| `--brand-coral` (`--brand-accent`) | `#C94A38` | Điểm nhấn hoa dại đỏ cam (chuỗi học tập, ưu tiên gấp) |
| `--status-success` / `--status-success-bg` | `#166534` / `#DCFCE7` | `Accepted` SQL, câu đúng, `Đạt đầy đủ` |
| `--status-warning` / `--status-warning-bg` | `#9A5B06` / `#FEF3C7` | `Partial`, cờ phân vân, hậu kiểm `confidence < 0.85` |
| `--status-danger` / `--status-danger-bg` | `#B91C1C` / `#FEE2E2` | `Wrong Answer`, lỗi SQL, quá tải `Overload > 1` |
| `--status-info` / `--status-info-bg` | `#0369A1` / `#E0F2FE` | Cold-Start, OCR đang chạy, gợi ý Socratic |

### 2.2. Bảng màu nhận diện 10 nhóm Taxonomy SQL (`db-pshit`)

| Nhóm Taxonomy | Màu nhãn (Text / Bg) |
| :--- | :--- |
| `01_modification` | `#9A3412` / `#FFEDD5` |
| `02_aggregation` | `#1E40AF` / `#DBEAFE` |
| `03_grouping_having` | `#3730A3` / `#E0E7FF` |
| `04_pivoting` | `#6B21A8` / `#F3E8FF` |
| `05_set_operations` | `#0F766E` / `#CCFBF1` |
| `06_relational_division` | `#9F1239` / `#FFE4E6` |
| `07_complex_join` | `#92400E` / `#FEF3C7` |
| `08_filtering` | `#075985` / `#E0F2FE` |
| `09_retrieval` | `#166534` / `#DCFCE7` |
| `10_complex` | `#334155` / `#E2E8F0` |

### 2.3. Bảng màu mặc định cho Môn học (Subject Color Presets)
6 mã màu chuẩn: `#2563EB`, `#0D9488`, `#7C3AED`, `#D97706`, `#DC2626`, `#4F46E5`.

---

## 3. Hệ thống Typography

### 3.1. Bộ font chữ (tối đa 2 họ chữ)
- **UI & Văn bản học thuật (hỗ trợ đầy đủ dấu Tiếng Việt):** `Plus Jakarta Sans` (nạp qua `next/font/google`, weights `400, 500, 600, 700, 800`, biến `--font-sans`).
- **Code SQL, JSON Schema, Bảng kết quả, Mã bài (`SQL1024`), Đồng hồ đếm ngược:** `JetBrains Mono` (weights `400, 500, 600`, biến `--font-mono`, bật `tabular-nums`).
- **Công thức Toán học:** Bộ font chuẩn của **KaTeX** nạp cục bộ từ `katex/dist/katex.min.css`.

### 3.2. Thang kích thước chữ (Type Scale)

| Cấp độ | Kích thước / Line-Height | Weight | Ứng dụng |
| :--- | :--- | :--- | :--- |
| `display` | `30px–48px` / `1.12` | `800` | Hero Panorama & Số đếm ngược lớn trên Dashboard |
| `h1` | `24px–26px` / `32px` | `700` | Tiêu đề trang (`/dashboard`, `/sql-lab`, `/cbt`) |
| `h2` | `18px` / `28px` | `600` | Tiêu đề phân vùng, tên bài tập SQL, câu hỏi đề thi |
| `h3` | `16px` / `24px` | `600` | Tiêu đề Card, tên bảng trong Schema Explorer |
| `body` | `14px–15px` / `24px` | `400` | Nội dung câu hỏi trắc nghiệm, tự luận, mô tả bài SQL |
| `code` | `14px` / `22px` | `400` | Truy vấn SQL trong Editor, giá trị ô trong Result Table |
| `caption` | `12px–13px` / `18px` | `500` | Nhãn Taxonomy, số trang nguồn RAG, phím tắt |

---

## 4. Quy chuẩn Hình khối Susun-Susun & Responsive

### 4.1. Hình học Susun-Susun (`src/components/nature/susun-card.tsx` & `globals.css`)
- **Bo góc mềm chuẩn hóa:** Pill (`rounded-full`) cho nút/input/tab; `rounded-[24px]–[28px]` cho thẻ nội dung & hộp thoại; `rounded-[30px]–[36px]` cho `Sidebar Rail`, Auth Shell và Hero Panorama.
- **Nhãn Tab gài nổi (`.susun-tab-cap`):** Gắn liền vào góc trên-trái của thẻ với góc lõm ngược bán kính `18px` tạo bằng `radial-gradient`.
- **Hốc hành động góc dưới-phải (`.susun-corner-cutout`):** Chứa nút tròn mũi tên lồng vào góc lõm nối liền bằng 2 fillet `18px` đồng màu nền cha (`--cutout-bg`).
- **Chuyển động thiên nhiên an toàn:** Lớp `DriftingClouds`, `FoliageCornerOverlay` và `RollingHillsDivider` (`src/components/nature/nature-ambient-layer.tsx`) chỉ sử dụng `transform`/`opacity` CSS nhẹ, tắt hoàn toàn khi `@media (prefers-reduced-motion: reduce)`.

### 4.2. Breakpoints Responsive
- **Mobile (`< 768px`, kiểm thử chuẩn tại `390px`):** Header nổi 1 dòng + **Floating Bottom Pill Dock** 5 mục (`Dashboard`, `CBT`, `SQL Lab`, `Tự luận`, `Menu` mở Drawer 9 phân khu) + CodeMirror 6.
- **Tablet & Desktop (`>= 768px` / `1280px`):** Thanh điều hướng nổi bên trái (`78px` thu gọn / `238px` mở rộng) + CodeMirror 6 + lưới 2–3 cột song song.

---

## 5. Quy chuẩn Tích hợp Figma (Design System Rules — 7 Hạng mục Chuẩn hóa)

### 5.1. Token Definitions
- Định nghĩa tập trung trong `:root` và `@theme inline` tại `src/app/globals.css`.
- Cấu trúc 3 tầng:
  - **Tầng nền & bề mặt:** `--bg-canvas`, `--bg-canvas-sky`, `--bg-canvas-meadow`, `--bg-surface`, `--bg-surface-muted`, `--bg-glass`, `--bg-editorial`, `--bg-editorial-deep`.
  - **Tầng chữ & viền:** `--text-primary`, `--text-secondary`, `--text-muted`, `--border-default`, `--border-strong`, `--border-focus`.
  - **Tầng ngữ nghĩa & SQL Taxonomy:** `--brand-primary`, `--brand-primary-hover`, `--brand-meadow`, `--brand-sky`, `--brand-sun`, `--brand-coral`, `--status-{success,warning,danger,info}` và `--tax-{01..10}-{text,bg}`.

### 5.2. Component Library
- Primitives tại `src/components/ui/*` xây dựng bằng `class-variance-authority` (CVA) + `cn()` (`clsx` + `tailwind-merge` trong `src/lib/utils.ts`).
- Thành phần chuẩn hóa gồm: `Button` (6 trạng thái tương tác), `Input`, `NumericInput` (cho phép xóa rỗng hoàn toàn khi đang gõ), `Textarea`, `Select`, `Badge`, `Card`, `Dialog`, `Alert`, `Tabs`, `Table`, `Progress`, `Skeleton`, `ToastProvider`.
- Thành phần hình khối & thiên nhiên tại `src/components/nature/*`: `SusunCard`, `SusunPillRail`, `DriftingClouds`, `FallingLeavesOverlay`, `BreezeWisps`, `FoliageCornerOverlay`, `RollingHillsDivider`.

```tsx
<Button loading={submitting} loadingText="Đang lưu..." feedbackState={saveState}>
  Lưu thay đổi
</Button>
```

### 5.3. Frameworks & Libraries
- **Framework:** Next.js App Router (React 19), TypeScript strict (`tsc --noEmit`).
- **Styling:** Tailwind CSS v4 (`@import "tailwindcss";` + `@theme inline`).
- **Chuyên biệt:** `lucide-react`, `katex` + `react-markdown` + `rehype-katex`, `@uiw/react-codemirror` (lazy `ssr: false`).

### 5.4. Asset Management
- Toàn bộ tranh minh họa thiên nhiên lưu cục bộ tại `public/images/nature/` (không phụ thuộc CDN ngoài), dựng qua `next/image` với `aspect-ratio` và `sizes` cố định để đạt CLS = 0.
- Logo thương hiệu và biểu tượng ứng dụng lưu tại `public/images/logo-kpractice.png`, `public/icon.png`, `public/og-cover.png`.

### 5.5. Icon System
- 100% sử dụng `lucide-react` với độ dày nét thống nhất (`14px`–`20px`), đặt `aria-hidden="true"` khi đi kèm nhãn chữ và `aria-label` rõ nghĩa cho nút chỉ có icon.
- Tuyệt đối không dùng emoji hay ký tự Unicode trang trí.

### 5.6. Styling Approach & Wrapping Guardrails
- Tailwind CSS v4 utilities kết hợp CSS variables và class `.susun-*` trong `src/app/globals.css`.
- **Quy tắc khoảng đệm chữ & bo góc:**
  - `rounded-full` chỉ dùng cho nút/pill **1 dòng** (`whitespace-nowrap`); mọi chip/nút có thể xuống nhiều dòng (tên chương dài, nút phương án khôi phục) bắt buộc dùng `rounded-[16px]–[20px]` với `px-3.5 py-2` và `text-left leading-snug` để chữ không sát mép bo tròn.
  - Tiêu đề (`h1, h2, h3`) dùng `text-wrap: balance`; văn bản mô tả dùng `text-wrap: pretty`.
  - Mọi cột flex/grid chứa nhãn dài bắt buộc có `min-w-0`; không dồn quá 2 cụm control đối nghịch trên cùng 1 hàng hẹp dưới `390px`.
  - Mọi CSS transition chỉ khai báo thuộc tính tường minh (`transition-[background-color,border-color,color,box-shadow,transform]`), tuyệt đối không dùng `transition-all`.

### 5.7. Project Structure
- Theo `docs/folder-structure.md`, bổ sung `src/components/nature/`, `src/components/ui/numeric-input.tsx`, `src/components/ui/toast.tsx`, `src/components/layout/navigation-progress.tsx` và các `loading.tsx` theo từng route segment trong `src/app/(dashboard)/`.

---

## 6. Quy chuẩn Trạng thái Tương tác & Chuyển trang

### 6.1. 6 Trạng thái Component Tương tác (Button & Controls)
1. **Default:** Màu nền, viền và `cursor: pointer` rõ ràng (`button:not(:disabled)`).
2. **Hover:** Đổi nền/viền rõ rệt kèm nâng nhẹ `-translate-y-[0.5px]` cho nút chính.
3. **Active / Pressed:** Thu nhẹ `active:scale-[0.98]`.
4. **Focus Visible:** Vòng sáng `ring-2 ring-[var(--border-focus)] ring-offset-2`.
5. **Loading / Pending:** Tự động khóa `disabled` + `aria-busy="true"`, hiển thị `Loader2` xoay và `loadingText` chống bấm gửi lặp.
6. **Success / Error Feedback:** Phản hồi trực quan ngắn trên nút (`feedbackState`) kết hợp `Toast` nổi (`useToast()`) và `Alert` inline nêu rõ nguyên nhân cùng cách khắc phục.

### 6.2. Quy chuẩn Nhập liệu Số (`NumericInput`)
- Lưu buffer chuỗi khi người dùng đang gõ để cho phép xóa sạch hoàn toàn về `""` (không tự động điền lại giá trị mặc định trên từng phím bấm).
- Kiểm tra biên (`min`/`max`) khi `onBlur` hoặc khi submit form kèm thông báo lỗi tiếng Việt và `aria-invalid="true"`.

### 6.3. Quy chuẩn Chuyển trang Mượt 3 Lớp
1. **Lớp 1 (Immediate Feedback):** `NavigationProgressBar` (`h-[3px]`) chạy ngay khi bấm `<Link>` nội bộ hoặc điều hướng bằng router, đồng thời hiển thị trạng thái pending trên mục điều hướng được chọn.
2. **Lớp 2 (Route Skeletons):** Các tệp `loading.tsx` dựng khung Skeleton Susun-Susun để route `force-dynamic` chuyển khung ngay lập tức.
3. **Lớp 3 (Entrance Motion):** Container nội dung chính chạy `.animate-route-enter` (`200ms`, `cubic-bezier(0.22, 1, 0.36, 1)`) và tắt hoàn toàn khi bật `prefers-reduced-motion`.

---

## 7. Quy chuẩn 4 Trạng thái Màn hình Bắt buộc

1. **Loading State (Skeleton):** Khối Skeleton bo tròn `rounded-[16px]`–`[26px]` mô phỏng đúng bố cục để tránh CLS.
2. **Empty State (`src/components/shared/empty-state.tsx`):** Hỗ trợ ảnh minh họa thiên nhiên AI (`illustrationSrc`) trong khung bo góc `rounded-[22px]` hoặc icon tròn nền dịu kèm 1 nút hành động chính dạng pill.
3. **Error State:** Khung viền đỏ nhẹ `rounded-[20px]` nêu rõ nguyên nhân bằng Tiếng Việt kèm nút thử lại.
4. **Cold-Start State:** Banner pill nổi màu xanh dương nhẹ ở góc trên khi phản hồi đầu vượt `3.000 ms`.
