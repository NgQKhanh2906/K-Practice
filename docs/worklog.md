# Nhật Ký Tiến Độ Dự Án (Worklog) — K-Practice

Tài liệu này dùng để theo dõi trạng thái triển khai từng Task trong `docs/roadmap.md`. Mọi mã Task (`TASK-01` đến `TASK-25`) khớp 1-1 với lộ trình phát triển 5 giai đoạn.

---

## 1. Bảng Tổng hợp Tiến độ theo Giai đoạn

| Giai đoạn | Phạm vi Task | Tổng số Task | Đã hoàn thành | Tiến độ |
| :--- | :--- | :---: | :---: | :---: |
| Giai đoạn 1: Khung lõi, MySQL 8.0, Auth, Planner & FSRS | `TASK-01` – `TASK-06` | 6 | 6 | 100% |
| Giai đoạn 2: Số hóa, Hậu kiểm, KaTeX & CBT | `TASK-07` – `TASK-11` | 5 | 5 | 100% |
| Giai đoạn 3: Phòng Lab SQL chuẩn DBLab PTIT | `TASK-12` – `TASK-16` | 5 | 5 | 100% |
| Giai đoạn 4: Tự luận RAG, Feynman & MCP Server | `TASK-17` – `TASK-20` | 4 | 4 | 100% |
| Giai đoạn 5: Anki `.apkg`, CI/CD & Deploy 0 đồng | `TASK-21` – `TASK-25` | 5 | 4 | 80% |
| **Tổng cộng toàn dự án** | **`TASK-01` – `TASK-25`** | **25** | **24** | **96%** |

---

## 2. Bảng Theo dõi Chi tiết 25 Task

Quy ước trạng thái: `TODO` | `IN_PROGRESS` | `DONE`

| Mã Task | Giai đoạn | Tên Task | Trạng thái | Ngày cập nhật | Ghi chú kỹ thuật / Lỗi phát sinh |
| :--- | :---: | :--- | :---: | :---: | :--- |
| `TASK-01` | Phase 1 | Khởi tạo khung Next.js, Tailwind CSS 4, shadcn/ui, `AGENTS.md` và Agent Skills | `DONE` | 2026-12-01 | Khởi tạo Next.js 16 + Tailwind v4 + 13 UI primitives + 3 Skills; `typecheck`, `lint`, `build` đạt 0 lỗi |
| `TASK-02` | Phase 1 | Thiết kế Drizzle MySQL 8.0 Schema, Dual Connection Pools & Seed Data | `DONE` | 2026-12-02 | 12 bảng MySQL 8.0 + tách `appDb`/`sandboxPool` + `seed.ts` (`ensureFulltextIndex()`) + `/api/health`; đã chạy `npm run db:verify` trên MySQL 8.0 Local đạt 12/12 bảng, FULLTEXT index & seed data |
| `TASK-03` | Phase 1 | Cấu hình Better Auth (Google OAuth `drive.file`) & Quản lý BYOK Gemini Keys | `DONE` | 2026-12-01 | Better Auth + `crypto.ts` AES-256-GCM (`crypto.test.ts` 5/5 pass) + `/api/settings/keys` + `/login`, `/register`, `/settings` |
| `TASK-04` | Phase 1 | Xây dựng AppShell Layout & CRUD Quản lý Môn học (`/subjects`) | `DONE` | 2026-12-01 | `AppShell`/`SidebarNav` 9 mục + Dark/Light toggle + `/api/subjects` & `src/lib/subjects/helpers.ts` + `/subjects` |
| `TASK-05` | Phase 1 | Thuật toán Chia lịch Động Đa môn, Backlog Recovery & Dashboard Pomodoro | `DONE` | 2026-12-01 | `scheduler.ts` Largest Remainder + 3 Recovery modes + Web Audio Pomodoro; `scheduler.test.ts` 6/6 pass; `/dashboard` |
| `TASK-06` | Phase 1 | Tích hợp `ts-fsrs` Engine, Hàng đợi Học/Ôn & Nhật ký Bất biến `review_logs` | `DONE` | 2026-12-01 | `fsrs-engine.ts` (retention 0.90->0.95 trong 14 ngày cuối, đẩy giờ ngủ 22:00-07:59 -> 08:00 UTC+7); `fsrs-engine.test.ts` 5/5 pass |
| `TASK-07` | Phase 2 | Gemini Free Key Rotator, Cooldown Queue & Zod Schemas | `DONE` | 2026-12-01 | `key-manager.ts` (BYOK + rotation + 429 backoff), `schemas.ts`, `prompts.ts`; `key-manager.test.ts` 5/5 pass |
| `TASK-08` | Phase 2 | Bộ Tiền xử lý Zero-Token (`.docx` OMML, `pdfjs-dist`), Storage Free & Google Picker | `DONE` | 2026-12-02 | `docx-parser.ts`, `pdf-parser.ts`, `storage.ts`, `/api/documents` (409 dedup + Google Drive), `GET /api/auth/google-token` (auto refresh token + `setOAuthToken` cho Picker); `parsers.test.ts` 11/11 pass |
| `TASK-09` | Phase 2 | Pipeline Ingestion theo Lô (`/api/documents/[id]/process`) & Theo dõi Tiến trình | `DONE` | 2026-12-01 | Xử lý lô 12 trang có cooldown, `paused_rate_limit` resume, `GET /api/documents/[id]/chunks`, `/ingest` |
| `TASK-10` | Phase 2 | Màn hình Hậu kiểm Split-View (`/verify`) & Trình dựng `KatexRenderer` | `DONE` | 2026-12-01 | `KatexRenderer` + ErrorBoundary + `validateLatexSyntax`, Split-View `/verify`, `/api/study-items` & `[id]` |
| `TASK-11` | Phase 2 | Ngân hàng Trắc nghiệm, Bộ tạo đề & Phòng thi Interleaved CBT Mode | `DONE` | 2026-12-01 | `/api/quiz/generate` & `/submit` (4 modes + leech `feynman_locked`), `/quiz`, `/cbt`, `/cbt/session/[id]` full-screen + `localStorage` |
| `TASK-12` | Phase 3 | SQL Pre-Execution Guard & Sandbox Runner (`sbx_<uuid>`) trên MySQL 8.0 | `DONE` | 2026-12-01 | `taxonomy.ts` (10 nhóm), `guard.ts` (`sql-guard.test.ts` pass), `runner.ts` (`sandboxPool` + `KILL QUERY` 3s + `DROP DATABASE` trong `finally`) |
| `TASK-13` | Phase 3 | SQL Comparator Engine Đủ 3 Chế độ (DQL / DML / DDL) & Route `/run`, `/judge` | `DONE` | 2026-12-02 | `comparator.ts` (DQL/DML/DDL), `/api/sql-lab/run`, `/api/sql-lab/judge`; `sql-comparator.test.ts` 9/9 pass; `sql-judge-sandbox.test.ts` 4/4 pass thực tế trên MySQL 8.0 Local (`SHOW DATABASES LIKE 'sbx_%'` rỗng) |
| `TASK-14` | Phase 3 | Import Đề `.html` DBLab PTIT & AI Sinh Kịch bản Sandbox Tự Kiểm Chứng | `DONE` | 2026-12-01 | `dblab-html-parser.ts` (`cheerio`) + `/api/sql-lab/import-html` sinh & tự kiểm chứng qua Sandbox |
| `TASK-15` | Phase 3 | Giao diện SQL Lab (`/sql-lab`, `/sql-lab/[id]`): Schema Explorer, Adaptive Editor & Result Diff | `DONE` | 2026-12-01 | `SchemaExplorerSidebar`, `AdaptiveSqlEditor` (`next/dynamic` Monaco `>=768px` / CodeMirror 6 `<768px`), `ResultDiffTable`, `/sql-lab`, `/sql-lab/[id]` |
| `TASK-16` | Phase 3 | Ba Mức Sư phạm SQL (Parsons / Faded / Free) & Gia sư Socratic 3 Nấc | `DONE` | 2026-12-01 | `ParsonsSqlBuilder` (Parsons + Faded), `SocraticHintDrawer`, `/api/sql-lab/hint`, `SqlLabWorkspace` |
| `TASK-17` | Phase 4 | Bộ tách Chunk & Hybrid Search Tiếng Việt trên MySQL 8.0 (`FULLTEXT` + Cosine RRF) | `DONE` | 2026-12-02 | `chunker.ts` (500-800 chars, overlap 100), `hybrid-search.ts` (`FULLTEXT` + Cosine RRF `k=60`); `rag.test.ts` 6/6 pass + integration test MySQL 8.0 trả `chunk_csdl_01` (trang 42) Top 1 trong `18.64 ms` |
| `TASK-18` | Phase 4 | Sinh & Tách Câu hỏi Tự luận RAG Kèm Checklist Dẫn chứng Trang Nguồn | `DONE` | 2026-12-01 | `/api/essay/generate` neo chặt `source_chunk_id` & `source_page` có thật trong tập chunk truy hồi |
| `TASK-19` | Phase 4 | Chấm Tự luận Analytic Checklist 3 Mức & Cổng Tự giải thích Feynman Dùng chung | `DONE` | 2026-12-01 | `/api/essay/grade` (`verifyChecklistEvidence` chống bịa trích dẫn), `/api/essay/feynman`, `FeynmanGateModal`, `/essay` |
| `TASK-20` | Phase 4 | Triển khai Cổng MCP Server 1 Chiều (`/api/mcp` Streamable HTTP) | `DONE` | 2026-12-02 | `src/lib/mcp/server.ts` (`mcp-handler` 4 tools), `/api/mcp` (`timingSafeEqual` Bearer + HTTP 401), `.agents/mcp_config.json`, `mcp-auth.test.ts` 11/11 pass + integration test đủ 4 tool trên MySQL 8.0 Local |
| `TASK-21` | Phase 5 | Xuất Thẻ Anki `.apkg` Trên Trình Duyệt & Sao lưu / Khôi phục `.json` | `DONE` | 2026-12-01 | `apkg-builder.ts` (`AnkiExport.create` + `/wasm/sql-wasm.wasm`), `backup-schema.ts`, `/api/anki/{export,backup,restore}`, `/anki`, `anki-builder.test.ts` 10/10 pass |
| `TASK-22` | Phase 5 | Cold-Start Banner, Tối ưu Bộ nhớ Render Free (`< 350 MB`) & Giao diện Landing | `DONE` | 2026-12-02 | `ColdStartBanner`, `src/app/page.tsx`, đủ SVG tĩnh + `public/favicon.ico` + `public/og-cover.png` (1200x630) + `openGraph` metadata; đo `next start` thực tế RAM `165.36 MB` (`< 350 MB`) |
| `TASK-23` | Phase 5 | Kiểm thử Toàn trình Bằng `/browser` & Hoàn thiện Unit/Integration Tests | `DONE` | 2026-12-02 | `typecheck` 0 lỗi, `lint` 0 lỗi, `vitest` 83/83 unit pass, `npm run test:integration` 7/7 pass trên MySQL 8.0 Local, `next build` exit 0 |
| `TASK-24` | Phase 5 | Thiết lập GitHub Actions CI/CD, Cron Job & Issue Templates | `DONE` | 2026-12-01 | `.github/workflows/{ci.yml,daily-scheduler-cron.yml}`, `.github/ISSUE_TEMPLATE/{bug_report,feature_request}.md` khớp 100% `docs/github-setup.md` |
| `TASK-25` | Phase 5 | Cấu hình `render.yaml`, Triển khai TiDB Cloud Free + Render Free & Smoke Test | `IN_PROGRESS` | 2026-12-03 | Đã cập nhật `render.yaml` chạy `npm run materials:upsert -- --skip-embeddings` trước `npm run build` để tự nạp `materials/.compiled/` vào TiDB Cloud khi deploy nhánh `main`; chờ kết quả deploy Render & Smoke Test Production |
| `UPGRADE-06` | Phase 6 (Song song) | Gia cố Database/Backend (`drizzle/`, `scripts/init-local-mysql.sql`, `scripts/verify-db.ts`, `/api/search`, `/api/analytics/overview`, `/api/exam-attempts`, `/api/documents/[id]`) & Tái thiết kế **Soft Organic Bento Studio UI/UX** | `DONE` | 2026-12-01 | `typecheck` 0 lỗi, `lint` 0 lỗi, `vitest` 83/83 unit pass (+9 test Analytics & Search), `next build` exit 0, `next start` RAM `175.84 MB` (`< 350 MB`), kiểm thử `/browser` (`1280x800` & `390x844`) & vá lỗi tràn nút Google/Header trên `390px` |
| `UPGRADE-07` | Phase 7 (Kiến trúc mới) | Chuyển sang **Shared Catalog** dùng chung toàn hệ thống (`is_system`, `user_subject_settings`), trang `/materials` (Tài liệu chung) & Pipeline nạp từ thư mục local `materials/<Tên môn học>/` (`scripts/materials-sync.ts`) | `DONE` | 2026-12-03 | Đẩy schema 13 bảng (`db:push` + `db:verify` đạt), `typecheck` 0 lỗi, `lint` 0 lỗi, `vitest` 89/89 unit pass, `test:integration` 7/7 pass, `materials:sync` chạy thông suốt; khóa sửa/xóa nội dung chung, giữ tùy chỉnh lịch thi cá nhân và gắn thông báo đang phát triển tại `/ingest`, `/verify` và import HTML `/sql-lab` |
| `UPGRADE-08` | Phase 8 (Dữ liệu học tập 3 môn) | Chuẩn hóa 100% nguồn đề (PDF text-marker, PDF scan/bút tích, PNG quiz & tự luận) của 3 môn (**Cơ sở dữ liệu**, **Lịch sử Đảng Cộng sản Việt Nam**, **Mạng máy tính**), nạp Local MySQL & cấu hình zero-AI auto-upsert cho Render deploy | `DONE` | 2026-12-03 | Bổ sung `pdf-marker-extractor.ts` & `scripts/prepare-materials.ts`; biên dịch `materials:sync -- --no-ai --skip-embeddings --force` đạt `3 subjects, 32 documents, 1091 chunks, 1882 study_items`; cập nhật `.gitignore` cho `materials/.compiled/**` (35 JSON, 3.44 MB); `typecheck`, `lint`, `vitest` 89/89 unit + 8/8 integration, `db:verify`, `next build` đều pass |
| `HARDEN-P0` | P0 (PR #28) | Gia cố bảo mật SQL Sandbox, Cổng Feynman, giới hạn lưu trữ, sửa lỗi Leaderboard/Settings | `DONE` | 2026-12-14 | Commit `eb07e53` / PR #28 (`fix/p0-security-and-stability`): bổ sung `feynman-guard.ts`, `content-schema.ts`, gia cố `guard.ts` / `runner.ts` / `comparator.ts`, kiểm soát giới hạn `docx-parser.ts` / `storage.ts`, sửa `/leaderboard` và `/settings`; bổ sung unit tests `feynman-guard.test.ts`, `sql-guard.test.ts`, `storage-and-docx-security.test.ts` |
| `PERF-P1` | P1 (PR #29) | Tối ưu RAG TiDB/MySQL, bổ sung transaction, rate limit, 5 index CSDL và giảm client bundle | `DONE` | 2026-12-14 | Commit `f24be98` / PR #29 (`feature/p1-performance-ram-db`): cải thiện recall `hybrid-search.ts`, bổ sung `rate-limit.ts` cho các API AI/SQL, bọc transaction cập nhật đồng bộ, thêm 5 index (`idx_users_mcp_token_hash`, `idx_sessions_user_id`, `idx_accounts_user_provider`, `idx_verifications_identifier`, `idx_fsrs_study_item_id`), tách `quiz-bank-browser.tsx`, giới hạn cache `key-manager.ts`; bổ sung `rate-limit.test.ts`, `workspace-search.test.ts` |
| `UX-P2` | P2 (PR #30) | Lưu bền `learning_steps` FSRS, bảo vệ luồng recovery/contest, giữ nháp CBT, Error Boundaries/A11y và chuẩn hóa Next.js 16 | `DONE` | 2026-12-14 | Commit `3b0fda3` / PR #30 (`fix/p2-logic-ux-next16`): thêm cột `learning_steps` trên `fsrs_cards` và cập nhật `fsrs-engine.ts`, siết guard `scheduler.ts` & `/api/contests`, giữ draft CBT trên `cbt-exam-workspace.tsx`, thêm `error.tsx`/`global-error.tsx`/`not-found.tsx`, cải thiện `dialog.tsx` & `command-palette.tsx`, hợp nhất `src/lib/shared/sql-taxonomy.ts`, bổ sung test `fsrs-engine.test.ts` & `scheduler.test.ts` |
| `OPS-P3` | P3 (Batch hiện tại) | Gia cố cấu hình Env/MCP/CI, pin dependency `"latest"`, dọn script cục bộ, sửa test bất đồng bộ và cập nhật tài liệu | `IN_PROGRESS` | 2026-12-14 | Siết `shouldSkipEnvValidation` trong `src/lib/env.ts`, bỏ fallback user đầu tiên trong `src/lib/mcp/server.ts`, thêm `GEMINI_MODEL_TUTOR`, cấu hình `permissions`/`concurrency`/retry trong `.github/workflows/{ci,daily-scheduler-cron}.yml`, pin toàn bộ `"latest"` ở `package.json`/`package-lock.json`, bỏ đường dẫn Windows cá nhân ở `scripts/prepare-materials.ts`, nạp lười `sandboxPool` ở `scripts/materials-sync.ts`, thay `setTimeout` bằng barrier Promise trong `tests/unit/perf-optimizations.test.ts`, đồng bộ `docs/database.md` và `docs/worklog.md` |

---

## 3. Quy tắc Cập nhật Nhật ký Phiên làm việc (Dành cho Google Antigravity)

Sau mỗi lần hoàn thành hoặc tạm dừng một Task:
1. Cập nhật cột **Trạng thái** (`IN_PROGRESS` hoặc `DONE`), **Ngày cập nhật** (`YYYY-MM-DD`) và tóm tắt ngắn kết quả chạy lệnh kiểm chứng (`npm run typecheck && npm test` hoặc kết quả `/browser`) vào cột **Ghi chú kỹ thuật**.
2. Cập nhật lại số lượng **Đã hoàn thành** và tỷ lệ **Tiến độ (%)** ở Bảng Tổng hợp tại Mục 1.
3. Nếu phát sinh lỗi hoặc thay đổi quyết định kiến trúc, ghi rõ nguyên nhân gốc và giải pháp đã áp dụng để các phiên làm việc sau (hoặc sau khi `/compact`) nắm bắt ngay ngữ cảnh.
