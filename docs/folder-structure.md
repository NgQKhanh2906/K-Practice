# Cây Thư Mục & Cấu Trúc Khung Dự Án (Folder Structure) — K-Practice

## 1. Cây thư mục chi tiết toàn dự án (Skeleton Structure)

```text
K-Practice/
├── AGENTS.md                                  # Luật dự án bắt buộc cho Google Antigravity (MySQL 8.0, Zero-Cost, Verification Loop)
├── README.md                                  # Tổng quan dự án, Tech Stack 0 đồng và hướng dẫn chạy Local MySQL Workbench 8.0
├── .env.example                               # Mẫu biến môi trường (DB App, DB Sandbox, Gemini Free Keys, Auth, Encryption)
├── .gitignore                                 # Loại trừ node_modules, .env*, .next, coverage, dist
├── package.json                               # Khai báo dependencies và scripts (dev, build, typecheck, test, db:push, db:seed)
├── tsconfig.json                              # Cấu hình TypeScript strict mode và path alias @/*
├── next.config.ts                             # Cấu hình Next.js App Router (headers, images, webpack/turbopack fallback cho SQL/Anki)
├── drizzle.config.ts                          # Cấu hình Drizzle Kit trỏ tới MySQL 8.0 (dialect: mysql)
├── render.yaml                                # Blueprint triển khai Render Free Web Service (0 USD)
├── vitest.config.ts                           # Cấu hình unit & integration test bằng Vitest
│
├── .agents/                                   # Cấu hình dành riêng cho Google Antigravity
│   ├── mcp_config.json                        # Khai báo kết nối MCP Server nội bộ (/api/mcp) cho Antigravity
│   └── skills/
│       ├── db-migration-safe/
│       │   └── SKILL.md                       # Quy trình sinh migration MySQL 8.0 an toàn, kiểm thử trước khi đẩy TiDB Cloud
│       ├── ui-exam-verify/
│       │   └── SKILL.md                       # Quy trình dùng /browser kiểm tra KaTeX ở 390px và 1280px, test CBT không mất bài
│       └── sql-judge-verify/
│           └── SKILL.md                       # Quy trình kiểm thử SQL Judge trên đủ 3 chế độ DQL/DML/DDL và xác nhận DROP sbx_*
│
├── .github/
│   ├── workflows/
│   │   ├── ci.yml                             # GitHub Actions: chạy typecheck, lint, vitest và next build khi push/PR
│   │   └── daily-scheduler-cron.yml           # GitHub Actions Cron: gọi /api/health và /api/planner/recompute mỗi ngày
│   └── ISSUE_TEMPLATE/
│       ├── bug_report.md                      # Mẫu báo lỗi chuẩn cho GitHub Issues
│       └── feature_request.md                 # Mẫu đề xuất tính năng mới
│
├── docs/                                      # Bộ tài liệu đặc tả 13 file (cùng README.md ở gốc thành 14 file)
│   ├── product.md                             # Tầm nhìn, Personas, USP, phạm vi MVP
│   ├── spec.md                                # Đặc tả chức năng FR-01..FR-08, luồng người dùng, xử lý ngoại lệ
│   ├── design-system.md                       # Quy chuẩn UI/UX Academic Focus Studio, màu sắc, typography, components
│   ├── assets.md                              # Icons lucide-react, fonts, SVG tĩnh và Concrete Seed Data
│   ├── folder-structure.md                    # Cây thư mục chi tiết và ranh giới phụ thuộc
│   ├── architecture.md                        # Kiến trúc tổng thể, sơ đồ Mermaid, bảo mật Sandbox & MCP
│   ├── database.md                            # Lược đồ ERD Mermaid, chi tiết 8 bảng MySQL 8.0 + bảng Auth, Indexes
│   ├── api.md                                 # Đặc tả 100% API Endpoints, Request/Response JSON, mã lỗi
│   ├── git-workflow.md                        # Chiến lược nhánh Git và chuẩn Conventional Commits
│   ├── github-setup.md                        # Hướng dẫn tạo repo, .env.example chi tiết, CI/CD secrets
│   ├── deploy.md                              # Hướng dẫn deploy 0 đồng lên TiDB Cloud Free + Render Free + Google OAuth
│   ├── roadmap.md                             # Lộ trình 5 giai đoạn chia nhỏ thành TASK-01..TASK-xx
│   └── worklog.md                             # Bảng theo dõi tiến độ khớp mã Task với roadmap.md
│
├── public/
│   ├── favicon.ico                            # Biểu tượng trình duyệt
│   ├── icon.svg                               # Icon SVG chuẩn vector
│   ├── og-cover.png                           # Ảnh chia sẻ mạng xã hội (1200x630)
│   └── images/
│       ├── logo-kpractice.svg                 # Logo wordmark/monogram K-Practice
│       ├── empty-sql-lab.svg                  # Minh họa Empty State cho SQL Lab
│       ├── empty-verify-queue.svg             # Minh họa Empty State cho Hậu kiểm
│       └── empty-subjects.svg                 # Minh họa Empty State cho Danh sách môn học
│
└── src/
    ├── app/
    │   ├── globals.css                        # Tailwind CSS 4 + CSS Variables Light/Dark + KaTeX overrides
    │   ├── layout.tsx                         # Root layout (Inter, JetBrains Mono, ThemeProvider, ColdStartBanner)
    │   ├── page.tsx                           # Trang chủ điều hướng (Landing gọn hoặc redirect vào /dashboard khi đã đăng nhập)
    │   │
    │   ├── (auth)/
    │   │   ├── login/page.tsx                 # Trang đăng nhập (Email/Mật khẩu + Google OAuth)
    │   │   └── register/page.tsx              # Trang đăng ký tài khoản
    │   │
    │   ├── (dashboard)/
    │   │   ├── layout.tsx                     # AppShell chứa SidebarNav (9 mục) + Header thanh công cụ
    │   │   ├── dashboard/page.tsx             # Đếm ngược ngày thi, Backlog Recovery Banner, khối Pomodoro 25 phút
    │   │   ├── subjects/page.tsx              # Quản lý môn học (exam_date, buffer_days, severity_weight, màu)
    │   │   ├── ingest/page.tsx                # Nạp Ảnh, PDF, DOCX, HTML DBLab, Google Drive Picker & Hàng đợi xử lý
    │   │   ├── verify/page.tsx                # Màn hình Hậu kiểm Split-View cho các câu confidence_score < 0.85
    │   │   ├── quiz/page.tsx                  # Ngân hàng trắc nghiệm & Bộ tạo đề (Theo chương / Mock / Điểm yếu)
    │   │   ├── cbt/
    │   │   │   ├── page.tsx                   # Chọn cấu hình phòng thi trộn đa chương (Interleaved CBT Mode)
    │   │   │   └── session/[id]/page.tsx      # Phòng thi toàn màn hình (ẩn Sidebar, đồng hồ, Question Navigator Grid)
    │   │   ├── essay/page.tsx                 # Ngân hàng Tự luận RAG, Sinh câu hỏi từ giáo trình & Chấm Checklist + Cổng Feynman
    │   │   ├── sql-lab/
    │   │   │   ├── page.tsx                   # Danh sách bài tập SQL lọc theo 10 nhóm Taxonomy & mức độ thành thạo
    │   │   │   └── [id]/page.tsx              # Không gian làm bài SQL (Schema Explorer, Editor, Parsons, Diff, Socratic)
    │   │   ├── anki/page.tsx                  # Cấu hình xuất Anki .apkg & Sao lưu/Khôi phục toàn bộ .json
    │   │   └── settings/page.tsx              # Quản lý đa khóa Gemini Free (BYOK), quỹ phút học/ngày, MCP Token
    │   │
    │   └── api/
    │       ├── auth/[...all]/route.ts         # Route handler của Better Auth (OAuth Google drive.file + Session)
    │       ├── health/route.ts                # Kiểm tra kết nối MySQL App DB + Sandbox DB (dùng cho Render & Cron)
    │       ├── subjects/
    │       │   ├── route.ts                   # GET danh sách môn, POST tạo môn mới
    │       │   └── [id]/route.ts              # PATCH cập nhật môn, DELETE xóa môn
    │       ├── documents/
    │       │   ├── route.ts                   # GET danh sách tài liệu, POST tiếp nhận upload/Google Drive
    │       │   ├── [id]/process/route.ts      # POST chạy lô bóc tách AI / tạo chunk RAG (có cooldown)
    │       │   └── [id]/chunks/route.ts       # GET xem đoạn văn bản gốc theo chunk_id và số trang
    │       ├── study-items/
    │       │   ├── route.ts                   # GET lọc câu hỏi/bài SQL, POST tạo thủ công
    │       │   └── [id]/route.ts              # PATCH hậu kiểm/chỉnh sửa câu, DELETE xóa mục
    │       ├── quiz/
    │       │   ├── generate/route.ts          # POST tạo phiên thi (chapter/mock/weakness/interleaved)
    │       │   └── submit/route.ts            # POST chấm bài thi, lưu exam_attempts và cập nhật FSRS
    │       ├── essay/
    │       │   ├── generate/route.ts          # POST tìm Hybrid Search RAG & sinh câu tự luận kèm Checklist
    │       │   ├── grade/route.ts             # POST chấm điểm Analytic Checklist 3 mức có trích dẫn
    │       │   └── feynman/route.ts           # POST gửi giải thích Cổng Feynman và nhận phản hồi mở khóa đáp án
    │       ├── sql-lab/
    │       │   ├── import-html/route.ts       # POST bóc tách file .html DBLab PTIT + sinh DDL/DML/Reference có tự kiểm chứng
    │       │   ├── run/route.ts               # POST chạy thử câu lệnh SQL trên Sandbox MySQL 8.0 (không chấm FSRS)
    │       │   ├── judge/route.ts             # POST chấm chính thức DQL/DML/DDL, trả Result Diff & cập nhật FSRS
    │       │   └── hint/route.ts              # POST gọi Gia sư Socratic 3 nấc cho bài SQL hiện tại
    │       ├── fsrs/
    │       │   ├── due/route.ts               # GET danh sách thẻ đến hạn ôn theo môn
    │       │   └── review/route.ts            # POST ghi nhận đánh giá (Again/Hard/Good/Easy) và thêm review_logs
    │       ├── planner/
    │       │   ├── daily/route.ts             # GET kế hoạch học hôm nay (Pomodoro 25p, Overload Ratio)
    │       │   └── recover/route.ts           # POST áp dụng 1 trong 3 phương án Backlog Recovery
    │       ├── anki/
    │       │   ├── export/route.ts            # POST chuẩn bị payload thẻ sạch cho client đóng gói .apkg
    │       │   ├── backup/route.ts            # GET xuất toàn bộ dữ liệu tài khoản ra tệp .json
    │       │   └── restore/route.ts           # POST khôi phục dữ liệu từ tệp .json sao lưu
    │       ├── settings/
    │       │   └── keys/route.ts              # GET trạng thái masked keys, PUT lưu mã hóa BYOK Gemini Keys
    │       └── mcp/
    │           └── route.ts                   # Cổng MCP Server 1 chiều (Streamable HTTP) cho Google Antigravity
    │
    ├── components/
    │   ├── ui/                                # Các primitive component từ shadcn/ui (Button, Card, Dialog, Table, Badge, Tabs...)
    │   ├── layout/
    │   │   ├── app-shell.tsx                  # Khung trang chính với responsive drawer mobile
    │   │   ├── sidebar-nav.tsx                # Thanh điều hướng 9 mục và nút thu gọn
    │   │   ├── theme-toggle.tsx               # Chuyển đổi Light / Dark Mode
    │   │   └── cold-start-banner.tsx          # Cảnh báo thân thiện khi Render Free thức dậy sau > 3s
    │   ├── shared/
    │   │   ├── katex-renderer.tsx             # Dựng Markdown + KaTeX an toàn có ErrorBoundary
    │   │   ├── feynman-gate-modal.tsx         # Modal Cổng Feynman dùng chung cho MCQ, Tự luận và SQL Lab
    │   │   └── empty-state.tsx                # Khung trạng thái rỗng chuẩn mực kèm SVG và nút hành động
    │   ├── planner/
    │   │   ├── countdown-card.tsx             # Thẻ đếm ngược ngày thi và thanh độ thành thạo
    │   │   ├── backlog-recovery-banner.tsx    # Banner quá tải kèm 3 nút phương án cứu lịch
    │   │   └── pomodoro-action-list.tsx       # Danh sách khối Pomodoro 25 phút kèm âm báo Web Audio tùy chọn
    │   ├── ingest/
    │   │   ├── ingestion-dropzone.tsx         # Vùng kéo thả Ảnh/PDF/DOCX/HTML + tích hợp Google Picker
    │   │   ├── batch-progress-tracker.tsx     # Thanh tiến trình từng lô trang và bộ đếm cooldown
    │   │   └── split-verify-panel.tsx         # Giao diện Split-View hậu kiểm cạnh ảnh gốc
    │   ├── quiz/
    │   │   ├── exam-builder-form.tsx          # Form chọn chế độ (Theo chương / Mock / Điểm yếu / Interleaved CBT)
    │   │   ├── cbt-exam-workspace.tsx         # Không gian làm bài thi toàn màn hình có phím tắt
    │   │   └── question-navigator-grid.tsx    # Lưới số thứ tự câu hỏi kèm trạng thái gắn cờ
    │   ├── essay/
    │   │   ├── essay-practice-pane.tsx        # Khung soạn bài tự luận và chọn mức tự đánh giá FSRS
    │   │   └── checklist-grader-view.tsx      # Bảng hiển thị kết quả chấm 3 mức kèm trích dẫn & link chunk gốc
    │   ├── sql-lab/
    │   │   ├── sql-lab-workspace.tsx          # Bố cục chính phòng Lab SQL (chuyển đổi 3 mức sư phạm)
    │   │   ├── schema-explorer-sidebar.tsx    # Cây bảng/cột/PK/FK và xem trước 5 dòng mẫu
    │   │   ├── adaptive-sql-editor.tsx        # Nạp động Monaco Editor (>= 768px) hoặc CodeMirror 6 (< 768px)
    │   │   ├── parsons-sql-builder.tsx        # Kéo-thả / bấm sắp xếp khối SQL Parsons và điền khuyết Faded SQL
    │   │   ├── result-diff-table.tsx          # Bảng hiển thị Result Set và so sánh Expected vs Actual Diff
    │   │   └── socratic-hint-drawer.tsx       # Ngăn kéo Gia sư Socratic 3 nấc khóa lời giải
    │   └── anki/
    │       ├── anki-export-panel.tsx          # Giao diện chọn môn/nhóm và chạy anki-apkg-export trên trình duyệt
    │       └── json-backup-panel.tsx          # Giao diện xuất/nhập bản sao lưu .json
    │
    └── lib/
        ├── env.ts                             # Kiểm tra biến môi trường bằng Zod khi khởi động (fail-fast)
        ├── crypto.ts                          # Mã hóa/giải mã AES-256-GCM cho BYOK Gemini Keys
        ├── auth/
        │   ├── auth.ts                        # Cấu hình Better Auth + Drizzle MySQL Adapter + Google OAuth
        │   └── session.ts                     # Helper lấy currentUser phía server (chặn 401 nếu chưa đăng nhập)
        ├── db/
        │   ├── index.ts                       # Khởi tạo pool kết nối MySQL 8.0 chính (`appDb`) qua mysql2 + Drizzle
        │   ├── sandbox-pool.ts                # Khởi tạo pool kết nối Sandbox riêng biệt (`sandboxPool` dùng SANDBOX_DATABASE_URL)
        │   ├── schema.ts                      # Định nghĩa toàn bộ 8 bảng nghiệp vụ + bảng Auth bằng mysqlTable
        │   └── seed.ts                        # Kịch bản nạp Concrete Seed Data (3 môn, 3 MCQ, 2 Tự luận, 3 SQL DQL/DML/DDL)
        ├── ai/
        │   ├── key-manager.ts                 # Xoay vòng Gemini Free Keys (BYOK -> Primary -> Backup) & Cooldown Rate-limit
        │   ├── schemas.ts                     # Zod schemas cho OCR JSON, Essay Checklist, SQL Generator, Feynman, Socratic
        │   └── prompts.ts                     # System prompts chuẩn hóa cho từng tác vụ AI
        ├── parsers/
        │   ├── docx-parser.ts                 # Chuyển .docx -> Markdown + LaTeX qua @aidalinfo/office-to-markdown
        │   ├── pdf-parser.ts                  # Trích xuất text theo trang bằng pdfjs-dist & chia lô 12 trang
        │   └── dblab-html-parser.ts           # Parse file .html DBLab / db-pshit bằng cheerio
        ├── rag/
        │   ├── chunker.ts                     # Tách văn bản 500–800 ký tự có gối đầu 100 ký tự kèm page_number
        │   └── hybrid-search.ts               # MySQL FULLTEXT MATCH + Cosine Similarity JSON + RRF (k=60)
        ├── sql-judge/
        │   ├── guard.ts                       # Bộ lọc chặn lệnh SQL phá hoại và ép MAX_EXECUTION_TIME(3000)
        │   ├── runner.ts                      # Vòng đời tạo sbx_<uuid> -> seed -> thực thi -> DROP DATABASE trong finally
        │   ├── comparator.ts                  # Engine đối chiếu Result Set (DQL), Snapshot bảng (DML) và INFORMATION_SCHEMA (DDL)
        │   └── taxonomy.ts                    # Hằng số và mô tả 10 nhóm Taxonomy SQL chuẩn db-pshit
        ├── fsrs/
        │   ├── scheduler.ts                   # Thuật toán chia lịch động đa môn (Largest Remainder + Backlog Recovery + Pomodoro)
        │   └── fsrs-engine.ts                 # Lớp bọc ts-fsrs (ngưỡng 0.90 -> 0.95 trong 14 ngày cuối, tránh giờ ngủ 22:00–08:00)
        ├── anki/
        │   └── apkg-builder.ts                # Đóng gói dữ liệu thẻ MCQ/Essay/SQL sang cấu trúc anki-apkg-export
        └── mcp/
            └── server.ts                      # Khai báo 4 tools MCP cho mcp-handler (Streamable HTTP)

└── tests/
    ├── unit/
    │   ├── scheduler.test.ts                  # Kiểm thử Largest Remainder Method, Overload Ratio và Backlog Recovery
    │   ├── fsrs-engine.test.ts                # Kiểm thử chuyển ngưỡng 0.90 -> 0.95 và đẩy mốc giờ ngủ 22:00–08:00
    │   ├── sql-comparator.test.ts             # Kiểm thử diff DQL (check_order true/false), DML snapshot và DDL metadata
    │   ├── sql-guard.test.ts                  # Kiểm thử chặn DROP DATABASE, SLEEP, INTO OUTFILE
    │   └── parsers.test.ts                    # Kiểm thử bóc HTML DBLab và phân tích văn bản PDF/DOCX
    └── integration/
        └── sql-judge-sandbox.test.ts          # Kiểm thử chạy thực tế 3 bài seed DQL/DML/DDL trên MySQL 8.0 Sandbox
```

---

## 2. Bảng giải thích trách nhiệm các phân khu chính

| Phân khu / Thư mục | Trách nhiệm cốt lõi |
| :--- | :--- |
| **`src/app/(dashboard)/`** | Chứa các trang giao diện người dùng được bảo vệ bởi phiên đăng nhập Better Auth. Ngoại trừ `cbt/session/[id]` chạy toàn màn hình, mọi trang dùng chung `AppShell`. |
| **`src/app/api/`** | Cổng giao tiếp Backend duy nhất (Route Handlers). Chịu trách nhiệm xác thực phiên, kiểm tra dữ liệu đầu vào bằng Zod và gọi xuống các module trong `src/lib/`. |
| **`src/lib/db/`** | Cô lập hoàn toàn hai luồng kết nối MySQL 8.0: `index.ts` phục vụ dữ liệu người dùng (`appDb`), còn `sandbox-pool.ts` chỉ kết nối tới `SANDBOX_DATABASE_URL` có quyền hạn chế trên `sbx_%`. |
| **`src/lib/sql-judge/`** | Trái tim của Trụ cột 3: kiểm soát an toàn truy vấn, quản lý vòng đời schema tạm `sbx_<uuid>`, thực thi 3 chế độ chấm DQL/DML/DDL và sinh dữ liệu Diff từng ô. |
| **`src/lib/rag/`** | Xử lý tách chunk tài liệu tiếng Việt và thực hiện tìm kiếm lai trên MySQL 8.0 (không phụ thuộc vector DB ngoài). |
| **`src/lib/fsrs/`** | Chứa toàn bộ toán học lập lịch: chia phút học đa môn hàng ngày theo phần dư lớn nhất và tính chu kỳ nhớ `ts-fsrs`. |
| **`src/lib/ai/`** | Quản lý hàng đợi cooldown, xoay vòng nhiều khóa Gemini Free (BYOK) và ép định dạng đầu ra bằng Zod Schema. |
| **`.agents/`** | Lưu quy chuẩn làm việc cho Google Antigravity (Skills tự kiểm chứng UI qua `/browser`, kiểm thử migration MySQL 8.0, kiểm thử SQL Judge và cấu hình kết nối MCP). |

---

## 3. Quy tắc Ranh giới Phụ thuộc (Dependency Boundaries)

Để mã nguồn luôn sạch, bảo mật và không gây lỗi đóng gói Client Bundle của Next.js (đặc biệt trên giới hạn RAM 512 MB của Render Free):

1. **Tách biệt tuyệt đối Server vs Client:**
   - Các tệp trong `src/components/` có gắn `"use client"` **KHÔNG BAO GIỜ** được import trực tiếp từ `src/lib/db/`, `src/lib/ai/`, `src/lib/sql-judge/`, `src/lib/crypto.ts` hay `src/lib/auth/auth.ts`.
   - Mọi tương tác dữ liệu từ Client Component phải đi qua `fetch('/api/...')` hoặc Server Actions gọi module server đã kiểm tra `session`.
2. **Nạp lười trình soạn thảo nặng (Dynamic Import):**
   - `AdaptiveSqlEditor` bắt buộc dùng `next/dynamic(..., { ssr: false })` để tách riêng **Monaco Editor** và **CodeMirror 6** thành chunk độc lập; trình duyệt di động không bao giờ phải tải 24 MB mã nguồn của Monaco.
3. **Không dùng chung kết nối giữa App DB và SQL Judge Sandbox:**
   - Tuyệt đối không truyền `appDb` vào bất kỳ hàm nào trong `src/lib/sql-judge/runner.ts`. Mọi lệnh SQL do người dùng nhập chỉ được phép chạy qua `sandboxPool`.
