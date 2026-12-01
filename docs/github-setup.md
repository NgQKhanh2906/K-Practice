# Cấu Hình Kho Lưu Trữ GitHub & CI/CD (GitHub Setup) — K-Practice

## 1. Thông số Tạo Kho Lưu Trữ GitHub (Repository Metadata)

- **Repository Name:** `K-Practice`
- **Visibility:** `Public` *(khuyến nghị Public để GitHub Actions miễn phí không giới hạn phút chạy cho CI và Cron Job; nếu để Private vẫn được miễn phí 2.000 phút/tháng, dư sức cho đồ án cá nhân)*
- **Description:** `All-in-One Exam Prep & SQL Lab Studio (MySQL 8.0 DBLab Judge, Vietnamese RAG, FSRS Dynamic Scheduler) built with Next.js & Zero-Cost Infrastructure.`
- **Topics:** `nextjs`, `typescript`, `mysql`, `drizzle-orm`, `fsrs`, `rag`, `sql-judge`, `gemini-api`, `mcp`, `ptit`
- **License:** `MIT License`
- **Branch Protection (cho nhánh `main` sau khi push code đầu tiên):**
  - Bật `Require a pull request before merging` (hoặc bật `Require status checks to pass before merging` chọn check `ci` từ GitHub Actions).
  - Bật `Do not allow bypassing the above settings` ở mức cơ bản nếu làm việc qua PR.

---

## 2. Nội dung Tệp `.gitignore` Chuẩn

```gitignore
# Dependencies
node_modules/
.pnp
.pnp.js

# Next.js & Build Outputs
.next/
out/
build/
dist/

# Environment Variables (Tuyệt đối không commit khóa bí mật)
.env
.env.local
.env.development.local
.env.test.local
.env.production.local
*.pem
*.crt

# Testing & Coverage
coverage/
playwright-report/
test-results/

# Logs & OS Files
npm-debug.log*
yarn-debug.log*
pnpm-debug.log*
.DS_Store
Thumbs.db
desktop.ini

# IDE & Antigravity Local Cache
.vscode/*
!.vscode/extensions.json
.idea/
*.swp
*.swo
```

---

## 3. Nội dung Tệp `.env.example` Đầy đủ 100%

Sao chép tệp này thành `.env.local` khi chạy ở máy cá nhân với MySQL Workbench 8.0 và điền đầy đủ lên mục Environment Variables của Render khi Deploy:

```env
# ==========================================
# 1. CẤU HÌNH ỨNG DỤNG & BẢO MẬT
# ==========================================
NODE_ENV="development"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
BETTER_AUTH_URL="http://localhost:3000"
# Chuỗi ngẫu nhiên tối thiểu 32 ký tự (sinh bằng: openssl rand -hex 32)
BETTER_AUTH_SECRET="replace_with_32_bytes_random_hex_string"
# Khóa 32 bytes (64 ký tự hex) dùng mã hóa AES-256-GCM cho BYOK Gemini Keys của người dùng
ENCRYPTION_SECRET="replace_with_64_hex_chars_for_aes_256_gcm"

# ==========================================
# 2. CƠ SỞ DỮ LIỆU MYSQL 8.0 (LOCAL & TIDB CLOUD FREE)
# ==========================================
# Local Workbench 8.0: mysql://root:matkhau@localhost:3306/kpractice_app
# TiDB Cloud Cluster 1: mysql://<user>:<pass>@<host>:4000/kpractice_app?ssl={"rejectUnauthorized":true}
DATABASE_URL="mysql://root:your_local_password@localhost:3306/kpractice_app"

# Tài khoản Sandbox tách biệt (Local chỉ cấp quyền sbx_%; Production là TiDB Cloud Cluster 2)
SANDBOX_DATABASE_URL="mysql://kpractice_sandbox:sandbox_local_pass@localhost:3306"

# ==========================================
# 3. GEMINI API FREE TIER (GOOGLE AI STUDIO - 0 ĐỒNG)
# ==========================================
# Khóa chính dùng cho OCR, tách câu trắc nghiệm và tạo embedding RAG
GEMINI_API_KEY_PRIMARY="your_free_gemini_api_key_1"
# Khóa tách riêng cho SQL Lab (sinh test/taxonomy và gia sư Socratic)
GEMINI_API_KEY_SQL="your_free_gemini_api_key_2"
# Khóa dự phòng khi khóa chính chạm giới hạn RPM (tùy chọn)
GEMINI_API_KEY_BACKUP=""

# Tên model (cho phép đổi nhanh qua biến môi trường khi Google cập nhật)
GEMINI_MODEL_LITE="gemini-2.5-flash-lite"
GEMINI_MODEL_STANDARD="gemini-2.5-flash"
GEMINI_MODEL_EMBEDDING="text-embedding-004"

# Thời gian trễ giữa các lô trang khi nạp PDF lớn (mili-giây)
GEMINI_BATCH_COOLDOWN_MS="5000"

# ==========================================
# 4. GOOGLE OAUTH & GOOGLE PICKER (QUYỀN drive.file)
# ==========================================
GOOGLE_CLIENT_ID="your_google_oauth_client_id.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="your_google_oauth_client_secret"
NEXT_PUBLIC_GOOGLE_API_KEY="your_google_picker_browser_api_key"
NEXT_PUBLIC_GOOGLE_APP_ID="your_google_cloud_project_number"

# ==========================================
# 5. LƯU TRỮ ẢNH ĐỀ THI FREE (KHÔNG CẦN THẺ TÍN DỤNG)
# ==========================================
# Phương án khuyến nghị: UploadThing Free (2 GB)
UPLOADTHING_TOKEN="your_uploadthing_free_token"
# Hoặc phương án dự phòng: Supabase Storage Free (1 GB)
# SUPABASE_URL=""
# SUPABASE_SERVICE_ROLE_KEY=""

# ==========================================
# 6. CỔNG MCP SERVER & CRON GITHUB ACTIONS
# ==========================================
# Token mặc định cho Antigravity gọi /api/mcp (ngoài token tạo trong giao diện Settings)
MCP_SERVER_TOKEN="replace_with_random_mcp_bearer_token"
# Token bí mật để GitHub Actions Cron gọi tái lập lịch ngày mới
CRON_SECRET="replace_with_random_cron_secret_token"
```

---

## 4. Cấu hình GitHub Actions (`.github/workflows/`)

### 4.1. Continuous Integration — `.github/workflows/ci.yml`
```yaml
name: K-Practice CI

on:
  push:
    branches: ["main", "develop"]
  pull_request:
    branches: ["main", "develop"]

jobs:
  ci:
    name: Typecheck, Lint, Test & Build
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: "20"
          cache: "npm"

      - name: Install dependencies
        run: npm ci

      - name: Run TypeScript typecheck
        run: npm run typecheck

      - name: Run ESLint
        run: npm run lint

      - name: Run Unit Tests (Vitest)
        run: npm test
        env:
          NODE_ENV: test
          BETTER_AUTH_SECRET: ci_test_secret_32_bytes_minimum_length
          ENCRYPTION_SECRET: 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
          DATABASE_URL: mysql://ci:ci@localhost:3306/kpractice_test
          SANDBOX_DATABASE_URL: mysql://ci:ci@localhost:3306

      - name: Build Next.js production bundle
        run: npm run build
        env:
          SKIP_ENV_VALIDATION: "true"
          NODE_OPTIONS: "--max-old-space-size=1536"
```

### 4.2. Daily Scheduler & Keep-Alive Cron — `.github/workflows/daily-scheduler-cron.yml`
```yaml
name: Daily FSRS & TiDB Keep-Alive Cron

on:
  schedule:
    # Chạy lúc 17:05 UTC hàng ngày = 00:05 sáng giờ Việt Nam (UTC+7)
    - cron: "5 17 * * *"
  workflow_dispatch:

jobs:
  trigger-daily-plan:
    name: Wake Render & Trigger Health + Daily Planner
    runs-on: ubuntu-latest

    steps:
      - name: Wake Render Free & check MySQL / TiDB health
        run: |
          echo "Checking health endpoint (allow up to 90s for Render cold start)..."
          curl --fail --retry 3 --retry-delay 15 --max-time 90 \
            -H "x-cron-secret: ${{ secrets.CRON_SECRET }}" \
            "${{ secrets.RENDER_APP_URL }}/api/health"

      - name: Trigger daily study plan recomputation
        run: |
          curl --fail --max-time 60 \
            -H "x-cron-secret: ${{ secrets.CRON_SECRET }}" \
            "${{ secrets.RENDER_APP_URL }}/api/planner/daily"
```

### 4.3. Bảng GitHub Repository Secrets cần cài đặt
Vào **GitHub Repository -> Settings -> Secrets and variables -> Actions -> New repository secret**, thêm 2 biến:

| Tên Secret | Giá trị mẫu | Mô tả |
| :--- | :--- | :--- |
| `RENDER_APP_URL` | `https://k-practice.onrender.com` | URL ứng dụng Render Free sau khi Deploy xong (không có dấu `/` ở cuối) |
| `CRON_SECRET` | `<chuoi_bi_mat_giong_trong_render>` | Phải khớp chính xác với biến `CRON_SECRET` cấu hình trên Render |

---

## 5. Issue Templates (`.github/ISSUE_TEMPLATE/`)

### 5.1. `.github/ISSUE_TEMPLATE/bug_report.md`
```markdown
---
name: Bao loi he thong (Bug Report)
about: Bao cao loi giao dien, loi cham SQL Judge, hoac loi FSRS / OCR
title: "[BUG] "
labels: bug
---

## Mo ta loi
Mo ta ngan gon hien tuong gap phai.

## Cac buoc tai hien
1. Vao trang '...'
2. Thuc hien thao tac '...'
3. Nhan duoc loi '...'

## Ket qua mong doi
He thong can hoat dong nhu the nao.

## Moi truong kiem tra
- Trinh duyet & Kich thuoc man hinh: (Desktop 1280px / Mobile 390px)
- Moi truong DB: (Local MySQL Workbench 8.0 / TiDB Cloud Production)
- Log Console / Network (neu co):
```

### 5.2. `.github/ISSUE_TEMPLATE/feature_request.md`
```markdown
---
name: De xuat tinh nang (Feature Request)
about: De xuat cai tien cho K-Practice trong pham vi 0 dong
title: "[FEAT] "
labels: enhancement
---

## Bai toan can giai quyet
Mo ta nhu cau hoc tap hoac on thi chua duoc dap ung.

## Giai phap de xuat
Mo ta ngan gon cach hoat dong va tac dong toi 4 tru cot hien co.

## Rang buoc 0 dong
Xac nhan giai phap khong phat sinh chi phi API tra phi hoac dich vu yeu cau the tin dung.
```
