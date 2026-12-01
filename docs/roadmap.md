# Lộ Trình Thực Thi Dự Án (Development Roadmap) — K-Practice

Lộ trình phát triển được chia thành **5 Giai đoạn (Phases)** tương ứng **25 Task độc lập (`TASK-01` đến `TASK-25`)** để Google Antigravity thực thi tuần tự trong khoảng 4–5 tuần. Mọi Task đều có ranh giới tệp, yêu cầu kỹ thuật và tiêu chí nghiệm thu đo lường được.

---

## Giai đoạn 1: Khung lõi, MySQL 8.0, Xác thực, Đếm ngược & Lập lịch FSRS (Tuần 1)

### TASK-01: Khởi tạo khung Next.js, Tailwind CSS 4, shadcn/ui, `AGENTS.md` và Agent Skills
- **File cần tạo/sửa:** `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `src/app/globals.css`, `src/app/layout.tsx`, `src/lib/env.ts`, `AGENTS.md`, `.agents/skills/db-migration-safe/SKILL.md`, `.agents/skills/ui-exam-verify/SKILL.md`, `.agents/skills/sql-judge-verify/SKILL.md`.
- **Yêu cầu kỹ thuật:** Khởi tạo Next.js App Router + React 19 + TypeScript strict + Tailwind CSS 4 + shadcn/ui + Lucide Icons. Cấu hình `next/font/google` (`Inter`, `JetBrains_Mono`), `katex/dist/katex.min.css`, Light/Dark CSS Variables từ `docs/design-system.md`. Xây dựng `src/lib/env.ts` kiểm tra biến môi trường bằng Zod (hỗ trợ `SKIP_ENV_VALIDATION=true` lúc build CI). Tạo tệp `AGENTS.md` và 3 Agent Skills chuẩn Antigravity.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Chạy `npm run typecheck`, `npm run lint` và `npm run build` thành công với `0` lỗi; `http://localhost:3000` hiển thị trang khung không có lỗi console.

### TASK-02: Thiết kế Drizzle MySQL 8.0 Schema, Dual Connection Pools & Seed Data
- **File cần tạo/sửa:** `drizzle.config.ts`, `src/lib/db/index.ts`, `src/lib/db/sandbox-pool.ts`, `src/lib/db/schema.ts`, `src/lib/db/seed.ts`, `src/app/api/health/route.ts`.
- **Yêu cầu kỹ thuật:** Cài `drizzle-orm`, `mysql2`. Định nghĩa đầy đủ 4 bảng Auth và 8 bảng nghiệp vụ bằng `mysqlTable` khớp 100% `docs/database.md` (bao gồm `FULLTEXT INDEX` trên `document_chunks.content` và các composite/unique indexes). Tách riêng `appDb` (`DATABASE_URL`) và `sandboxPool` (`SANDBOX_DATABASE_URL`). Viết `seed.ts` nạp đúng bộ dữ liệu mẫu trong `docs/assets.md` (3 môn học, 3 MCQ, 2 Essay kèm Checklist, 3 SQL DQL/DML/DDL). Cài đặt `GET /api/health` kiểm tra `SELECT 1` trên cả 2 pool.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Chạy `npx drizzle-kit push` lên MySQL 8.0 Local thành công toàn bộ 12 bảng; kiểm tra trên MySQL Workbench 8.0 thấy đủ chỉ mục và dữ liệu seed sau `npm run db:seed`; `GET /api/health` trả `200 OK` với cả hai DB `connected`.

### TASK-03: Cấu hình Better Auth (Google OAuth `drive.file`) & Quản lý BYOK Gemini Keys
- **File cần tạo/sửa:** `src/lib/crypto.ts`, `src/lib/auth/auth.ts`, `src/lib/auth/session.ts`, `src/app/api/auth/[...all]/route.ts`, `src/app/api/settings/keys/route.ts`, `src/app/(auth)/login/page.tsx`, `src/app/(auth)/register/page.tsx`, `src/app/(dashboard)/settings/page.tsx`.
- **Yêu cầu kỹ thuật:** Tích hợp Better Auth với Drizzle MySQL Adapter cho Email/Mật khẩu và Google OAuth (chỉ xin phạm vi `openid email profile` và `drive.file`). Viết `crypto.ts` dùng AES-256-GCM để mã hóa/giải mã tối đa 3 khóa Gemini Free BYOK lưu vào `users.encrypted_gemini_keys`. Cài đặt `GET/PUT /api/settings/keys` cho phép sửa `daily_budget_mins`, cập nhật khóa BYOK (chỉ trả dạng masked `****abcd`) và tạo mới/băm SHA-256 `MCP_TOKEN`.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Đăng ký và đăng nhập thành công cả Email và Google; lưu khóa API trong `/settings` và kiểm tra trực tiếp trong MySQL Workbench cột `encrypted_gemini_keys` là chuỗi mã hóa, API `GET /api/settings/keys` không bao giờ trả khóa gốc.

### TASK-04: Xây dựng AppShell Layout & CRUD Quản lý Môn học (`/subjects`)
- **File cần tạo/sửa:** `src/components/layout/app-shell.tsx`, `src/components/layout/sidebar-nav.tsx`, `src/components/layout/theme-toggle.tsx`, `src/components/shared/empty-state.tsx`, `src/app/(dashboard)/layout.tsx`, `src/app/(dashboard)/subjects/page.tsx`, `src/app/api/subjects/route.ts`, `src/app/api/subjects/[id]/route.ts`.
- **Yêu cầu kỹ thuật:** Xây dựng thanh điều hướng 9 mục responsive (Sidebar `240px` trên Desktop, Drawer trên Mobile `390px`) và nút đổi Light/Dark Mode. Xây dựng đầy đủ API CRUD môn học (`GET/POST/PATCH/DELETE`) lọc bắt buộc theo `user_id` và giao diện quản lý `exam_date`, `buffer_days` (`0..7`), `severity_weight` (`0.8..1.5`), `daily_unit_minutes` và 6 màu preset.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Tạo, sửa, xóa môn học phản ánh ngay vào MySQL; tạo môn với `exam_date` trong quá khứ hoặc `severity_weight` ngoài `[0.8, 1.5]` bị Zod chặn trả `HTTP 400`.

### TASK-05: Thuật toán Chia lịch Động Đa môn, Backlog Recovery & Dashboard Pomodoro
- **File cần tạo/sửa:** `src/lib/fsrs/scheduler.ts`, `src/app/api/planner/daily/route.ts`, `src/app/api/planner/recover/route.ts`, `src/components/planner/countdown-card.tsx`, `src/components/planner/backlog-recovery-banner.tsx`, `src/components/planner/pomodoro-action-list.tsx`, `src/app/(dashboard)/dashboard/page.tsx`, `tests/unit/scheduler.test.ts`.
- **Yêu cầu kỹ thuật:** Cài đặt đầy đủ hệ phương trình chia lịch động ($D_{\text{eff}, i}$, $E_i$, $P_i$, $\Phi_i$, $A_i$, `Overload Ratio`), thuật toán làm tròn Largest Remainder Method đảm bảo $\sum \text{round}(A_i) = \text{Budget}$, sinh 3 phương án Backlog Recovery khi `Overload Ratio > 1.0`, và quy đổi phút thành danh sách phiên Pomodoro 25 phút kèm âm báo Web Audio tùy chọn. Hỗ trợ `x-cron-secret` trên `GET /api/planner/daily`.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** `tests/unit/scheduler.test.ts` vượt qua 100% các test case (tổng phút phân bổ khớp chính xác `240` phút không lệch 1 phút, kích hoạt đúng `Overload Ratio > 1`, áp dụng được 3 chế độ `recover`); Dashboard hiển thị đúng số ngày đếm ngược và khối Pomodoro.

### TASK-06: Tích hợp `ts-fsrs` Engine, Hàng đợi Học/Ôn & Nhật ký Bất biến `review_logs`
- **File cần tạo/sửa:** `src/lib/fsrs/fsrs-engine.ts`, `src/app/api/fsrs/due/route.ts`, `src/app/api/fsrs/review/route.ts`, `tests/unit/fsrs-engine.test.ts`.
- **Yêu cầu kỹ thuật:** Cài `ts-fsrs`. Xây dựng lớp bọc tự động nâng `target_retention` từ `0.90` lên `0.95` khi môn học có $D_{\text{left}} \le 14$ ngày (trần tối đa `0.97`), giới hạn `maximum_interval = min(180, max(1, D_left - 1))`, tách bạch hàng đợi `learning` và `review`, tự động đẩy mốc `due` rơi vào khung `22:00–07:59` (`Asia/Ho_Chi_Minh`) sang `08:00` sáng kế tiếp, cập nhật `consecutive_again` và `lapses` trên `fsrs_cards`, và chỉ thêm mới (append-only) vào `review_logs`.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** `tests/unit/fsrs-engine.test.ts` xác nhận thẻ có $S = 10$ ngày rút chu kỳ đúng theo ngưỡng 90% vs 95%, mốc giờ ngủ `23:30` bị đẩy thành `08:00` hôm sau, và mọi lượt review đều tạo thêm dòng mới trong `review_logs`.

---

## Giai đoạn 2: Số hóa Tài liệu, Hậu kiểm, KaTeX & Phòng thi Trắc nghiệm / CBT (Tuần 2)

### TASK-07: Gemini Free Key Rotator, Cooldown Queue & Zod Schemas
- **File cần tạo/sửa:** `src/lib/ai/key-manager.ts`, `src/lib/ai/schemas.ts`, `src/lib/ai/prompts.ts`.
- **Yêu cầu kỹ thuật:** Cài `ai`, `@ai-sdk/google`. Xây dựng `key-manager.ts` giải mã khóa BYOK của người dùng trước, sau đó xoay vòng sang `GEMINI_API_KEY_PRIMARY` / `GEMINI_API_KEY_SQL` / `GEMINI_API_KEY_BACKUP`. Cài đặt cơ chế retry với Exponential Backoff (2s -> 5s -> 10s) khi gặp `HTTP 429` và cơ chế cooldown giữa các lô. Định nghĩa Zod Schemas cho OCR JSON, Essay Checklist, SQL Generator, Feynman và Socratic.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Mock lỗi `HTTP 429` trên Key 1 chứng minh `key-manager.ts` tự động xoay sang Key 2 thành công; nếu tất cả Key hết hạn mức trả mã lỗi ứng dụng `GEMINI_RATE_LIMITED`.

### TASK-08: Bộ Tiền xử lý Zero-Token (`.docx` OMML, `pdfjs-dist`), Storage Free & Google Picker
- **File cần tạo/sửa:** `src/lib/parsers/docx-parser.ts`, `src/lib/parsers/pdf-parser.ts`, `src/components/ingest/ingestion-dropzone.tsx`, `src/app/api/documents/route.ts`, `tests/unit/parsers.test.ts`.
- **Yêu cầu kỹ thuật:** Cài `@aidalinfo/office-to-markdown`, `pdfjs-dist`, `uploadthing` (hoặc `@supabase/supabase-js` cho Storage Free). Parse `.docx` giữ công thức OMML thành LaTeX và tách ảnh MathType OLE nếu có. Đọc PDF kiểm tra mật độ text từng trang (`>= 80 ký tự/trang`) để phân nhánh text vs scan, chia lô 12 trang. Tích hợp Google Picker API dùng Access Token phạm vi `drive.file` của người dùng để tải tệp từ Drive về xử lý. Tính SHA-256 `content_hash` chống nạp trùng (`HTTP 409`).
- **Tiêu chí nghiệm thu (Acceptance Criteria):** `tests/unit/parsers.test.ts` chuyển đổi thành công `.docx` chứa phân số/tích phân OMML sang LaTeX hợp lệ và đọc đúng số trang PDF mẫu; upload trùng 1 file vào cùng môn trả `HTTP 409 DUPLICATE_DOCUMENT`.

### TASK-09: Pipeline Ingestion theo Lô (`/api/documents/[id]/process`) & Theo dõi Tiến trình
- **File cần tạo/sửa:** `src/app/api/documents/[id]/process/route.ts`, `src/app/api/documents/[id]/chunks/route.ts`, `src/components/ingest/batch-progress-tracker.tsx`, `src/app/(dashboard)/ingest/page.tsx`.
- **Yêu cầu kỹ thuật:** Xử lý từng lô 12 trang có nghỉ `cooldown_ms`, lưu tiến độ `processed_pages` sau mỗi lô thành công để có thể resume nếu gặp `paused_rate_limit`. Tự động đặt `is_verified = false` cho các `study_items` có `confidence_score < 0.85` hoặc thiếu đáp án/lỗi ngoặc LaTeX. Tạo giao diện `/ingest` hiển thị thanh tiến trình, số câu vừa tách và nút **Tiếp tục lô còn lại**.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Nạp PDF mẫu hoặc ảnh đề thi tạo thành công bản ghi trong `documents` và `study_items`; khi mô phỏng ngắt giữa chừng ở trang 12/24 và gọi lại `/process`, hệ thống tiếp tục từ trang 13 mà không trùng câu trang 1–12.

### TASK-10: Màn hình Hậu kiểm Split-View (`/verify`) & Trình dựng `KatexRenderer`
- **File cần tạo/sửa:** `src/components/shared/katex-renderer.tsx`, `src/components/ingest/split-verify-panel.tsx`, `src/app/(dashboard)/verify/page.tsx`, `src/app/api/study-items/route.ts`, `src/app/api/study-items/[id]/route.ts`.
- **Yêu cầu kỹ thuật:** Cài `katex` và `react-markdown`/`remark-math`/`rehype-katex` (hoặc wrapper an toàn có ErrorBoundary bắt lỗi cú pháp LaTeX). Xây dựng màn hình `/verify` hiển thị danh sách câu `is_verified = false`: bên trái xem ảnh chụp gốc (hoặc đoạn Markdown trang nguồn), bên phải sửa nội dung/đáp án/LaTeX xem trước trực tiếp rồi bấm duyệt (`PATCH /api/study-items/:id`) và tự động tạo thẻ `fsrs_cards` trạng thái `new`.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Câu 3 trong Seed Data (`confidence_score: 0.81`, `is_verified: false`) hiển thị đúng trên `/verify`; công thức LaTeX sai ngoặc không làm sập trang; sau khi bấm Duyệt, số lượng hàng chờ giảm đi 1 và thẻ xuất hiện trong `fsrs_cards`.

### TASK-11: Ngân hàng Trắc nghiệm, Bộ tạo đề & Phòng thi Interleaved CBT Mode
- **File cần tạo/sửa:** `src/app/api/quiz/generate/route.ts`, `src/app/api/quiz/submit/route.ts`, `src/components/quiz/exam-builder-form.tsx`, `src/components/quiz/cbt-exam-workspace.tsx`, `src/components/quiz/question-navigator-grid.tsx`, `src/app/(dashboard)/quiz/page.tsx`, `src/app/(dashboard)/cbt/page.tsx`, `src/app/(dashboard)/cbt/session/[id]/page.tsx`.
- **Yêu cầu kỹ thuật:** Hỗ trợ đủ 4 chế độ (`chapter`, `mock`, `weakness`, `interleaved`). Riêng chế độ `interleaved` (Interleaved CBT Mode) bắt buộc chọn tối thiểu 2 `topic_tag` khác nhau, xáo trộn câu và đáp án, mở giao diện toàn màn hình ẩn Sidebar, hỗ trợ phím tắt `1–4` / `Left` / `Right`, nút gắn cờ phân vân, lưu nháp chọn đáp án vào `localStorage` và nộp bài ghi vào `exam_attempts` + cập nhật FSRS. Nếu câu sai bị khóa bởi quy tắc leech (`lapses >= 2` hoặc sai 2 lần liên tiếp), trả cờ `feynman_locked: true` để chuyển qua Cổng Feynman.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Làm trọn vẹn 1 phiên Interleaved CBT trên giao diện toàn màn hình, tải lại trang giữa chừng không mất đáp án đã chọn, bấm nộp bài lưu đúng điểm và đáp án vào bảng `exam_attempts`.

---

## Giai đoạn 3: Phòng Lab Thực Hành SQL Chuẩn DBLab PTIT & `db-pshit` (Tuần 3)

### TASK-12: SQL Pre-Execution Guard & Sandbox Runner (`sbx_<uuid>`) trên MySQL 8.0
- **File cần tạo/sửa:** `src/lib/sql-judge/taxonomy.ts`, `src/lib/sql-judge/guard.ts`, `src/lib/sql-judge/runner.ts`.
- **Yêu cầu kỹ thuật:** Khai báo hằng số 10 nhóm Taxonomy từ `thanhtrnnn/db-pshit`. Xây dựng `guard.ts` chặn mọi câu lệnh nguy hiểm (`DROP DATABASE`, `GRANT`, `CREATE USER`, `LOAD DATA`, `INTO OUTFILE`, `SLEEP`, `BENCHMARK`, `mysql.*`) và cho phép `INFORMATION_SCHEMA` chỉ với logic hệ thống của DDL judge. Xây dựng `runner.ts` chạy qua `sandboxPool`: tạo `CREATE DATABASE sbx_<uuid>`, chạy `setup_ddl_sql` + `seed_dml_sql`, áp dụng timeout `3.000 ms` (`MAX_EXECUTION_TIME(3000)` / Promise race + `KILL QUERY`), giới hạn `500` dòng và luôn `DROP DATABASE IF EXISTS sbx_<uuid>` trong khối `finally`.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Chạy `tests/unit/sql-guard.test.ts` chặn 100% lệnh cấm trả lỗi `SQL_FORBIDDEN_STATEMENT`; sau khi chạy thực tế trên Sandbox MySQL 8.0 (kể cả khi query lỗi cú pháp hoặc timeout), kiểm tra `SHOW DATABASES LIKE 'sbx_%'` trả về rỗng.

### TASK-13: SQL Comparator Engine Đủ 3 Chế độ (DQL / DML / DDL) & Route `/run`, `/judge`
- **File cần tạo/sửa:** `src/lib/sql-judge/comparator.ts`, `src/app/api/sql-lab/run/route.ts`, `src/app/api/sql-lab/judge/route.ts`, `tests/unit/sql-comparator.test.ts`, `tests/integration/sql-judge-sandbox.test.ts`.
- **Yêu cầu kỹ thuật:** Cài đặt đối chiếu cho cả 3 chế độ:
  - `dql`: Chuẩn hóa kiểu số/ngày, so khớp cột (`strict_column_names`), sắp xếp chuẩn hóa dòng nếu `check_order = false`, xuất `row_diffs` từng dòng/cột sai lệch.
  - `dml`: So sánh snapshot `SELECT * FROM <target_tables>` sau khi chạy `user_sql` với sau khi chạy `reference_sql` trên 2 schema sạch giống nhau.
  - `ddl`: Kiểm tra `INFORMATION_SCHEMA.COLUMNS`, `TABLE_CONSTRAINTS`, `KEY_COLUMN_USAGE` và chạy mảng `valid_inserts` / `invalid_inserts_must_fail`.
  Kết nối kết quả `judge` với `fsrs-engine.ts` (`Accepted` -> `Good`/`Easy`, `Wrong Answer` -> `Again` + kiểm tra cờ `feynman_locked`).
- **Tiêu chí nghiệm thu (Acceptance Criteria):** `tests/unit/sql-comparator.test.ts` và `tests/integration/sql-judge-sandbox.test.ts` vượt qua 100% cả 3 bài Seed (`SQL-DEMO-003` DQL, `SQL-DEMO-008` DML, `SQL-DEMO-012` DDL) trên MySQL 8.0 Local cả trường hợp `Accepted` và `Wrong Answer`.

### TASK-14: Import Đề `.html` DBLab PTIT & AI Sinh Kịch bản Sandbox Tự Kiểm Chứng
- **File cần tạo/sửa:** `src/lib/parsers/dblab-html-parser.ts`, `src/app/api/sql-lab/import-html/route.ts`.
- **Yêu cầu kỹ thuật:** Cài `cheerio`. Parse tệp `.html` DBLab PTIT (cấu trúc `problems/*.html` như trong `thanhtrnnn/db-pshit`) trích xuất tiêu đề, mô tả và bảng mẫu. Gọi Gemini Free Key SQL sinh `setup_ddl_sql`, `seed_dml_sql`, `ddl_assertions`, `reference_sql`, `faded_template`, `parsons_blocks` và gán `taxonomy_tag` (1–10). Trước khi lưu vào `study_items`, tự động chạy thử kịch bản vừa sinh qua `runner.ts` + `comparator.ts` để xác nhận `reference_sql` chạy `Accepted` không lỗi cú pháp.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Tải lên 1 tệp `.html` mẫu theo định dạng `db-pshit` tạo thành công bản ghi `study_items` với `item_type = 'sql'`, `sandbox_verified: true` và gán đúng 1 trong 10 nhãn Taxonomy.

### TASK-15: Giao diện SQL Lab (`/sql-lab`, `/sql-lab/[id]`): Schema Explorer, Adaptive Editor & Result Diff
- **File cần tạo/sửa:** `src/components/sql-lab/schema-explorer-sidebar.tsx`, `src/components/sql-lab/adaptive-sql-editor.tsx`, `src/components/sql-lab/result-diff-table.tsx`, `src/components/sql-lab/sql-lab-workspace.tsx`, `src/app/(dashboard)/sql-lab/page.tsx`, `src/app/(dashboard)/sql-lab/[id]/page.tsx`.
- **Yêu cầu kỹ thuật:** Trang danh sách lọc theo 10 nhóm Taxonomy và tỷ lệ hoàn thành. Trang chi tiết dùng `next/dynamic(..., { ssr: false })` nạp **Monaco Editor** khi `width >= 768px` (autocomplete tên bảng/cột của bài hiện tại) và **CodeMirror 6** khi `width < 768px`. Cài đặt `SchemaExplorerSidebar` hiển thị PK/FK và 5 dòng mẫu; `ResultDiffTable` tô màu xanh/đỏ từng ô sai lệch khi `Wrong Answer`; lưu nháp code vào `localStorage`.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Mở `/sql-lab/sql_demo_003` trên `/browser` ở `1280px` tải Monaco Editor, ở `390px` tải CodeMirror 6 và không tràn khung ngang; nộp sai hiện bảng Diff rõ lệch dòng/cột, nộp đúng hiện `Accepted`.

### TASK-16: Ba Mức Sư phạm SQL (Parsons / Faded / Free) & Gia sư Socratic 3 Nấc
- **File cần tạo/sửa:** `src/components/sql-lab/parsons-sql-builder.tsx`, `src/components/sql-lab/socratic-hint-drawer.tsx`, `src/app/api/sql-lab/hint/route.ts`.
- **Yêu cầu kỹ thuật:** Xây dựng tab chuyển đổi giữa 3 mức: **Mức 1 (SQL Parsons)** cho phép sắp xếp các khối lệnh xáo trộn (có khối nhiễu) bằng kéo-thả hoặc nút bấm lên/xuống trên di động rồi ghép thành SQL gửi thẳng xuống `/judge`; **Mức 2 (Faded SQL)** điền các ô trống vào khung câu lệnh; **Mức 3 (Free Coding)** gõ tự do. Xây dựng `POST /api/sql-lab/hint` và `SocraticHintDrawer` khóa nút xem `reference_sql` cho tới khi qua đủ 3 nấc gợi ý (hoặc đạt `Accepted`, và tuân thủ Cổng Feynman nếu là thẻ leech).
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Hoàn thành bài `SQL-DEMO-003` bằng chế độ Parsons (bỏ qua khối nhiễu `INNER JOIN`), bấm Submit đạt `Accepted`; nút xem lời giải mẫu bị khóa trước khi bấm đủ 3 nấc Socratic.

---

## Giai đoạn 4: Tự luận RAG Tiếng Việt, Cổng Feynman & Cổng MCP Server (Tuần 4)

### TASK-17: Bộ tách Chunk & Hybrid Search Tiếng Việt trên MySQL 8.0 (`FULLTEXT` + Cosine RRF)
- **File cần tạo/sửa:** `src/lib/rag/chunker.ts`, `src/lib/rag/hybrid-search.ts`.
- **Yêu cầu kỹ thuật:** Viết `chunker.ts` tách tài liệu Markdown theo heading/đoạn (`500–800` ký tự, gối đầu `100` ký tự) giữ nguyên `page_number` và `heading_path`. Viết `hybrid-search.ts` thực thi song song truy vấn `MATCH(content) AGAINST(? IN NATURAL LANGUAGE MODE)` của MySQL 8.0 và tính Cosine Similarity trong Node.js trên cột `embedding` JSON của `document_chunks`, hợp nhất kết quả theo RRF (`k = 60`).
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Gọi tìm kiếm truy vấn `"tính chất ACID chuyển khoản"` trên dữ liệu seed trả về `chunk_csdl_01` (trang `42`) đứng vị trí Top 1 trong dưới `50 ms`.

### TASK-18: Sinh & Tách Câu hỏi Tự luận RAG Kèm Checklist Dẫn chứng Trang Nguồn
- **File cần tạo/sửa:** `src/app/api/essay/generate/route.ts`.
- **Yêu cầu kỹ thuật:** Dùng `hybrid-search.ts` lấy Top 6 chunk liên quan nhất cho `topic_query`, gọi Gemini Free với Zod Schema sinh câu tự luận kèm `rubric_checklist` 3–6 ý chính. Mỗi ý trong Checklist phải chứa `source_chunk_id` và `source_page` hợp lệ có thật trong tập chunk vừa truy hồi (chặn hoàn toàn việc AI tự bịa số trang không tồn tại).
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Sinh 2 câu tự luận từ chunk seed, mọi phần tử trong `rubric_checklist` đều liên kết đúng tới `chunk_id` và `page_number` tồn tại trong bảng `document_chunks`.

### TASK-19: Chấm Tự luận Analytic Checklist 3 Mức & Cổng Tự giải thích Feynman Dùng chung
- **File cần tạo/sửa:** `src/app/api/essay/grade/route.ts`, `src/app/api/essay/feynman/route.ts`, `src/components/shared/feynman-gate-modal.tsx`, `src/components/essay/checklist-grader-view.tsx`, `src/components/essay/essay-practice-pane.tsx`, `src/app/(dashboard)/essay/page.tsx`.
- **Yêu cầu kỹ thuật:** API `/grade` chấm từng ý trong `rubric_checklist` theo đúng 3 mức `full`/`partial`/`missing` và ép AI trích nguyên văn câu trong bài làm sinh viên; nếu `total_score_pct < 70` hoặc có ý `partial`, bật `require_self_verification = true` để người học đối chiếu đáp án gốc trước khi bấm nút đánh giá FSRS. Xây dựng `FeynmanGateModal` và `POST /api/essay/feynman` dùng chung cho cả 3 trang (`/quiz`, `/essay`, `/sql-lab`): chặn xem đáp án đối với thẻ `lapses >= 2` hoặc sai 2 lần liên tiếp cho tới khi người học nhập giải thích tối thiểu 40 ký tự và nhận phản hồi AI.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Chấm bài tự luận thiếu ý Atomicity trả đúng mức `missing` cho ý đó kèm trích dẫn chính xác cho các ý đạt; thẻ có `lapses = 2` khi trả lời sai bị khóa lời giải bởi `FeynmanGateModal` và mở khóa ngay sau khi gửi giải thích hợp lệ.

### TASK-20: Triển khai Cổng MCP Server 1 Chiều (`/api/mcp` Streamable HTTP)
- **File cần tạo/sửa:** `src/lib/mcp/server.ts`, `src/app/api/mcp/route.ts`, `.agents/mcp_config.json`.
- **Yêu cầu kỹ thuật:** Cài `mcp-handler`. Triển khai route `POST /api/mcp` xác thực `Authorization: Bearer <token>` (so sánh `timingSafeEqual` với `MCP_SERVER_TOKEN` hoặc `users.mcp_token_hash`). Đăng ký đủ 4 tools (`search_study_chunks`, `get_weak_topics`, `list_sql_problems`, `get_daily_study_plan`) theo đặc tả trong `docs/api.md`. Cấu hình `.agents/mcp_config.json` để Google Antigravity kết nối được ngay.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Gọi `POST /api/mcp` không có token trả `HTTP 401`; có token hợp lệ gọi thành công cả 4 tool từ Google Antigravity (hoặc kịch bản HTTP test) trả về đúng dữ liệu từ MySQL 8.0.

---

## Giai đoạn 5: Xuất Anki `.apkg`, Tối ưu Render Free, CI/CD & Deploy (Tuần 5)

### TASK-21: Xuất Thẻ Anki `.apkg` Trên Trình Duyệt & Sao lưu / Khôi phục `.json`
- **File cần tạo/sửa:** `src/lib/anki/apkg-builder.ts`, `src/app/api/anki/export/route.ts`, `src/app/api/anki/backup/route.ts`, `src/app/api/anki/restore/route.ts`, `src/components/anki/anki-export-panel.tsx`, `src/components/anki/json-backup-panel.tsx`, `src/app/(dashboard)/anki/page.tsx`.
- **Yêu cầu kỹ thuật:** Cài `anki-apkg-export`. API `/api/anki/export` chuẩn bị dữ liệu sạch theo bộ lọc (môn học, loại thẻ, thẻ yếu) để trình duyệt đóng gói thành tệp `.apkg` (giữ công thức dạng MathJax `\(...\)`). Cài đặt `GET /api/anki/backup` và `POST /api/anki/restore` sử dụng transaction MySQL để sao lưu và phục hồi toàn bộ kho học liệu không trùng lặp ID.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Xuất thành công tệp `.apkg` chứa đủ MCQ, Essay và SQL từ Seed Data; xuất `.json` backup và restore lại trên một tài khoản/database trống khôi phục nguyên vẹn 100% số lượng môn, câu hỏi và lịch sử FSRS.

### TASK-22: Cold-Start Banner, Tối ưu Bộ nhớ Render Free (`< 350 MB`) & Giao diện Landing
- **File cần tạo/sửa:** `src/components/layout/cold-start-banner.tsx`, `src/app/page.tsx`, `public/images/logo-kpractice.svg`, `public/images/empty-sql-lab.svg`, `public/images/empty-verify-queue.svg`, `public/images/empty-subjects.svg`.
- **Yêu cầu kỹ thuật:** Tạo bộ SVG tĩnh tối giản, hoàn thiện trang chủ `src/app/page.tsx` (tự động điều hướng vào `/dashboard` nếu đã có phiên đăng nhập). Cài đặt cơ chế theo dõi fetch global: nếu yêu cầu đầu tiên chờ quá `3.000 ms`, hiển thị `ColdStartBanner` và tự retry 1 lần cho request `GET`. Rà soát `next.config.ts` và dynamic imports để giữ mức RAM production dưới `350 MB`.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Kiểm tra toàn bộ 4 trạng thái (Loading, Empty, Error, Cold-Start) trên tất cả các trang không có lỗi hiển thị; tiến trình `next start` khi chạy tải bình thường tiêu thụ dưới `350 MB` RAM.

### TASK-23: Kiểm thử Toàn trình Bằng `/browser` & Hoàn thiện Unit/Integration Tests
- **File cần tạo/sửa:** Bổ sung hoàn chỉnh các test trong `tests/unit/` và `tests/integration/`.
- **Yêu cầu kỹ thuật:** Chạy toàn bộ bộ test tự động (`npm run typecheck && npm run lint && npm test`). Dùng trình duyệt `/browser` của Antigravity kiểm thử luồng End-to-End (đăng nhập -> dashboard -> ingest/verify -> Interleaved CBT -> SQL Lab DQL/DML/DDL -> Essay Checklist & Feynman -> Export `.apkg`) trên cả hai kích thước màn hình `1280px` và `390px`, chụp ảnh xác nhận 0 lỗi Console và 0 lỗi HTTP 5xx.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** 100% test suite xanh; ảnh chụp `/browser` ở `390px` và `1280px` xác nhận KaTeX, bảng SQL Diff và lưới CBT không tràn khung ngang.

### TASK-24: Thiết lập GitHub Actions CI/CD, Cron Job & Issue Templates
- **File cần tạo/sửa:** `.gitignore`, `.env.example`, `.github/workflows/ci.yml`, `.github/workflows/daily-scheduler-cron.yml`, `.github/ISSUE_TEMPLATE/bug_report.md`, `.github/ISSUE_TEMPLATE/feature_request.md`.
- **Yêu cầu kỹ thuật:** Tạo đầy đủ các tệp cấu hình khớp 100% nội dung trong `docs/github-setup.md`. Đảm bảo workflow CI chạy sạch không cần kết nối Internet DB thật và workflow Cron cấu hình đúng mốc `5 17 * * *` (00:05 UTC+7).
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Push lên nhánh GitHub thấy workflow `K-Practice CI` chuyển màu xanh hoàn toàn các bước `typecheck`, `lint`, `test` và `build`.

### TASK-25: Cấu hình `render.yaml`, Triển khai TiDB Cloud Free + Render Free & Smoke Test
- **File cần tạo/sửa:** `render.yaml`, cập nhật `docs/worklog.md`.
- **Yêu cầu kỹ thuật:** Tạo `render.yaml` chuẩn xác theo `docs/deploy.md`. Khởi tạo 2 cluster TiDB Cloud Starter Free (Singapore), cấu hình Google Cloud OAuth (`drive.file`), Gemini Free Keys, UploadThing Free và deploy lên Render Free Web Service. Thực hiện đủ 8 hạng mục Smoke Test trên URL Production thực tế.
- **Tiêu chí nghiệm thu (Acceptance Criteria):** Toàn bộ 8/8 hạng mục Smoke Test trên URL Render Production đạt chuẩn; workflow Cron GitHub Actions chạy thử thủ công thành công; tổng chi phí trên mọi bảng điều khiển dịch vụ bằng **0 USD**.
