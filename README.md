# K-Practice — All-in-One Exam Prep & SQL Lab Studio

**K-Practice** là nền tảng web ôn thi đại học khối ngành Công nghệ Thông tin hợp nhất dành cho cá nhân sinh viên, kết hợp 4 trụ cột cốt lõi: **Số hóa tài liệu đa nguồn thành đề trắc nghiệm**, **Ôn tập và chấm tự luận qua RAG tiếng Việt & MCP**, **Phòng Lab thực hành truy vấn Cơ sở dữ liệu (MySQL 8.0) theo chuẩn DBLab PTIT**, và **Bộ lập lịch ôn thi tự động theo thuật toán lặp lại ngắt quãng FSRS**.

Dự án được thiết kế chuyên biệt để phát triển bằng **Google Antigravity** (gói Google AI Pro) và vận hành với **chi phí hạ tầng & API bằng 0 đồng**, không yêu cầu thẻ tín dụng.

---

## 1. Kiến trúc 4 Trụ cột & 3 Tính năng bổ sung

| Nhóm tính năng | Thành phần chính | Công nghệ & Cơ chế vận hành |
| :--- | :--- | :--- |
| **Trụ cột 1: Trắc nghiệm & Số hóa** | Nhập Ảnh chụp, PDF (text/scan), Word (`.docx`), Google Drive; màn hình Hậu kiểm (`confidence_score < 0.85`); bộ tạo đề thi thử 3 chế độ. | `pdfjs-dist`, `@aidalinfo/office-to-markdown` (bảo toàn công thức OMML sang LaTeX), Google Picker (`drive.file`), Gemini Vision Free Tier, KaTeX. |
| **Trụ cột 2: Tự luận RAG & MCP** | Kho ngữ cảnh RAG tiếng Việt; sinh/tách câu tự luận kèm Checklist ý chính gắn trang nguồn; chấm phân tích 3 mức chống lạm phát điểm; cổng MCP Server cho Antigravity. | MySQL 8.0 Hybrid Search (`FULLTEXT INDEX` + Vector JSON Cosine Similarity theo RRF), Gemini Embedding Free Tier, `mcp-handler` (`/api/mcp` Streamable HTTP). |
| **Trụ cột 3: SQL Lab chuẩn DBLab PTIT** | 10 nhóm kỹ thuật SQL (theo `thanhtrnnn/db-pshit`); chấm tự động 3 chế độ DQL (`SELECT`), DML (`INSERT`/`UPDATE`/`DELETE`), DDL (`CREATE`/`ALTER`); Schema Explorer; Result Diff; 3 mức sư phạm & Socratic 3 nấc. | MySQL 8.0 Sandbox cô lập (`sbx_<uuid>`, timeout 3 giây), Monaco Editor (desktop `>= 768px`) / CodeMirror 6 (mobile), SQL Parsons / Faded SQL, Gemini Free. |
| **Trụ cột 4: Đếm ngược & FSRS** | Thuật toán chia lịch động đa môn (`Overload Ratio`, Backlog Recovery 3 phương án); quy đổi khối Pomodoro 25 phút; lịch trí nhớ vi mô. | `ts-fsrs` (nâng mục tiêu nhớ 90% lên 95% trong 14 ngày cuối), tách hàng đợi `learning`/`review`, tránh giờ ngủ 22:00–08:00, bảng `review_logs` bất biến. |
| **3 Tính năng bổ sung** | 1. **Interleaved CBT Mode** (thi trộn đa chương toàn màn hình).<br>2. **Feynman Self-Explanation Gate** (cổng tự giải thích cho thẻ sai lặp lại).<br>3. **Xuất/Nhập Anki `.apkg`** (ôn ngoại tuyến trên điện thoại). | `anki-apkg-export` (tương thích `collection.anki2`), cơ chế leech card (`lapses >= 2`), bộ lọc đa chương ngẫu nhiên. |

---

## 2. Ngăn xếp công nghệ (Zero-Cost Tech Stack)

| Lớp hệ thống | Công nghệ lựa chọn | Lý do & Định mức 0 đồng |
| :--- | :--- | :--- |
| **Framework & UI** | Next.js (App Router), React 19, TypeScript (strict), Tailwind CSS 4, shadcn/ui | Monolith 1 repo duy nhất, đồng bộ type giữa Frontend và Backend. |
| **ORM & Database** | Drizzle ORM (`drizzle-orm/mysql2`), `mysql2`, **MySQL 8.0** | Local dùng trực tiếp **MySQL Workbench 8.0**. Production dùng **TiDB Cloud Starter Free** (tương thích MySQL 8.0, 0 USD không thẻ, 2 cluster riêng cho App DB và SQL Judge Sandbox). |
| **Xác thực** | Better Auth (MySQL Drizzle Adapter) + Google OAuth | Lưu phiên đăng nhập trực tiếp trong MySQL, cấp quyền `drive.file` cho Google Picker. |
| **AI & OCR** | Vercel AI SDK (`ai`, `@ai-sdk/google`) + **Gemini API Free Tier** | 0 USD trên Google AI Studio (không gắn Billing). Hỗ trợ tách nhiều API key Free + BYOK trong Cài đặt + hàng đợi cooldown tránh HTTP 429. |
| **Lưu trữ tệp** | Google Picker (`drive.file`) + UploadThing Free (2 GB) hoặc Supabase Storage Free (1 GB) | Không sử dụng dịch vụ đòi hỏi nhập thẻ tín dụng. PDF/DOCX trích xuất in-memory và lưu Markdown/JSON vào MySQL; ảnh cắt đề nén WebP lưu trên Storage Free. |
| **Triển khai & CI/CD** | **Render Free Web Service** + **GitHub Actions** | Deploy Next.js Full-stack 0 đồng (512 MB RAM, 750 giờ/tháng); GitHub Actions chạy test/typecheck tự động và Cron Job tái lập lịch mỗi sáng. |

---

## 3. Bản đồ tài liệu đặc tả (14 File Spec & Skeleton)

Toàn bộ thiết kế hệ thống của **K-Practice** được lưu tại thư mục gốc và thư mục `docs/`:

1. `README.md` — Tổng quan dự án, Tech Stack 0 đồng và hướng dẫn chạy Local với MySQL Workbench 8.0.
2. `docs/product.md` — Tầm nhìn sản phẩm, chân dung người dùng, bài toán giải quyết, USP và phạm vi MVP.
3. `docs/spec.md` — Đặc tả yêu cầu chức năng (`FR-01` đến `FR-08`), luồng người dùng, quy tắc nghiệp vụ và xử lý ngoại lệ.
4. `docs/design-system.md` — Quy chuẩn giao diện Academic Focus Studio, bảng mã màu Hex (Light/Dark), Typography, Components và trạng thái màn hình.
5. `docs/assets.md` — Danh sách icons (`lucide-react`), fonts, SVG minh họa, âm thanh Web Audio và dữ liệu mẫu Seed Data đầy đủ.
6. `docs/folder-structure.md` — Cây thư mục chi tiết đến từng file của toàn bộ dự án và quy tắc ranh giới phụ thuộc.
7. `docs/architecture.md` — Kiến trúc tổng thể, luồng dữ liệu Mermaid, cơ chế bảo mật Sandbox/MCP và đánh đổi kỹ thuật.
8. `docs/database.md` — Thiết kế chi tiết 8 bảng MySQL 8.0 + bảng Auth, sơ đồ ERD Mermaid, kiểu dữ liệu, khóa ngoại và Indexes.
9. `docs/api.md` — Đặc tả 100% API Endpoints, JSON Request/Response mẫu, middleware và bảng mã lỗi chuẩn.
10. `docs/git-workflow.md` — Chiến lược phân nhánh Git, quy ước đặt tên nhánh và chuẩn Conventional Commits.
11. `docs/github-setup.md` — Cấu hình GitHub Repository, `.env.example`, `.gitignore`, GitHub Actions CI/CD & Cron Job.
12. `docs/deploy.md` — Hướng dẫn triển khai từng bước lên TiDB Cloud Starter Free, Render Free Web Service và Google OAuth Console.
13. `docs/roadmap.md` — Lộ trình 5 giai đoạn chia nhỏ thành các `TASK-xx` độc lập kèm tiêu chí nghiệm thu.
14. `docs/worklog.md` — Bảng theo dõi tiến độ thực thi khớp 100% mã Task với `roadmap.md`.

---

## 4. Hướng dẫn khởi chạy nhanh trên Local (Windows + MySQL Workbench 8.0)

### 4.1. Yêu cầu môi trường
- Node.js phiên bản `20.x` hoặc `22.x` (LTS) và `npm` đi kèm.
- **MySQL Server 8.0** và **MySQL Workbench 8.0** đã cài đặt trên máy Windows.
- Tài khoản Google để tạo `GEMINI_API_KEY` miễn phí tại Google AI Studio và cặp `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` trên Google Cloud Console (không cần kích hoạt thanh toán).

### 4.2. Chuẩn bị Cơ sở dữ liệu trên MySQL Workbench 8.0
Mở MySQL Workbench 8.0, kết nối bằng tài khoản `root` cục bộ và chạy đoạn SQL khởi tạo hai vùng dữ liệu tách biệt (1 cho ứng dụng, 1 tài khoản Sandbox riêng biệt cho SQL Judge):

```sql
-- 1. Tạo Database chính cho ứng dụng K-Practice
CREATE DATABASE IF NOT EXISTS kpractice_app
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

-- 2. Tạo tài khoản hạn chế quyền chỉ dành cho SQL Judge Sandbox (chỉ được thao tác trên schema sbx_%)
CREATE USER IF NOT EXISTS 'kpractice_sandbox'@'localhost' IDENTIFIED BY 'sandbox_local_pass';
GRANT ALL PRIVILEGES ON `sbx\_%`.* TO 'kpractice_sandbox'@'localhost';
FLUSH PRIVILEGES;
```

### 4.3. Cấu hình biến môi trường và khởi chạy
1. Tạo tệp `.env.local` từ mẫu `.env.example` (chi tiết đầy đủ xem tại `docs/github-setup.md`):
   - `DATABASE_URL="mysql://root:<mat_khau_root>@localhost:3306/kpractice_app"`
   - `SANDBOX_DATABASE_URL="mysql://kpractice_sandbox:sandbox_local_pass@localhost:3306"`
   - `GEMINI_API_KEY_PRIMARY="<free_key_1>"`
   - `GEMINI_API_KEY_SQL="<free_key_2>"`
   - `BETTER_AUTH_SECRET="<chuoi_ngau_nhien_32_ky_tu>"`
   - `BETTER_AUTH_URL="http://localhost:3000"`
2. Cài đặt thư viện và đẩy schema Drizzle lên MySQL 8.0:
   ```powershell
   npm install
   npx drizzle-kit push
   npm run db:seed
   ```
3. Khởi động máy chủ phát triển:
   ```powershell
   npm run dev
   ```
4. Truy cập `http://localhost:3000` trên trình duyệt và kiểm tra các bảng vừa tạo trực tiếp trong MySQL Workbench 8.0.
