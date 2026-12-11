# AGENTS.md — Quy chuẩn Phát triển Dự án K-Practice

Tài liệu này quy định các luật bắt buộc dành cho Google Antigravity và mọi tác nhân phát triển trên kho mã nguồn **K-Practice**.

## 1. Kiến trúc & Cơ sở dữ liệu MySQL 8.0
- Toàn bộ ứng dụng sử dụng **MySQL 8.0** qua `drizzle-orm/mysql2` và `mysql2`, tương thích hoàn toàn với **MySQL Workbench 8.0** (Local) và **TiDB Cloud Starter Free** (Production).
- Mọi bảng dùng bảng mã `utf8mb4` và collation `utf8mb4_unicode_ci`. Khóa chính là `VARCHAR(36)` (UUID v4 sinh từ ứng dụng).
- Tách biệt tuyệt đối 2 pool kết nối:
  1. `appDb` (`src/lib/db/index.ts`, dùng `DATABASE_URL`): Chỉ phục vụ dữ liệu nghiệp vụ và xác thực.
  2. `sandboxPool` (`src/lib/db/sandbox-pool.ts`, dùng `SANDBOX_DATABASE_URL`): Chỉ phục vụ SQL Judge Sandbox với `multipleStatements: true` và quyền giới hạn trên `sbx_%`.
- Tuyệt đối không truyền `appDb` vào `src/lib/sql-judge/` và không chạy truy vấn SQL của người dùng trên `appDb`.

## 2. Quy chuẩn Ràng buộc Hạ tầng 0 Đồng (Zero-Cost)
- Không cài đặt các thư viện nặng phía server như `puppeteer`, `playwright` hoặc `monaco-editor` trực tiếp vào server bundle. Dùng `@uiw/react-codemirror` (CodeMirror 6) nạp lười bằng `next/dynamic(..., { ssr: false })`.
- Mọi khóa Gemini API Free BYOK của người dùng phải mã hóa AES-256-GCM trước khi lưu vào MySQL và không bao giờ trả bản rõ về client.
- Luôn hỗ trợ xoay vòng khóa Gemini Free + hàng đợi cooldown khi gặp `HTTP 429`.
- Giữ mức tiêu thụ RAM của tiến trình `next start` dưới `350 MB` để vận hành ổn định trên Render Free (512 MB RAM).

## 3. Ranh giới Server / Client & Giao diện
- Các Client Component (`"use client"`) trong `src/components/` không được import trực tiếp từ `src/lib/db/`, `src/lib/ai/`, `src/lib/sql-judge/`, `src/lib/crypto.ts` hay `src/lib/auth/auth.ts`.
- Toàn bộ giao diện sử dụng tiếng Việt, thiết kế theo phong cách Susun-Susun Nature Studio (100% Pure Light Mode, `docs/design-system.md`), dùng icon từ `lucide-react` và tuyệt đối không dùng emoji hay icon Unicode.
- Mọi công thức KaTeX và bảng dữ liệu SQL phải nằm trong khung cuộn ngang an toàn, không làm tràn khung trên màn hình `390px` và `1280px`.

## 4. Quy trình Kiểm chứng Bắt buộc (Verification Loop)
Trước khi đánh dấu hoàn thành một Task, phải chạy đầy đủ:
1. `npm run typecheck` (`tsc --noEmit`)
2. `npm run lint` (`eslint .`)
3. `npm test` (`vitest run`)
4. `SKIP_ENV_VALIDATION=true npm run build` (`next build`)

## 5. Tài liệu tham chiếu chuẩn
- Cây thư mục: `docs/folder-structure.md`
- Lược đồ DB: `docs/database.md`
- Đặc tả API: `docs/api.md`
- Giao diện & Token: `docs/design-system.md`
- Dữ liệu mẫu: `docs/assets.md`
- Quy trình Git: `docs/git-workflow.md`

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
