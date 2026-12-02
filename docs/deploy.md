# Hướng Dẫn Triển Khai 0 Đồng (Deployment Guide) — K-Practice

Tài liệu này hướng dẫn từng bước triển khai **K-Practice** từ máy cá nhân lên môi trường Internet công khai với **tổng chi phí 0 USD** và **không cần thẻ tín dụng quốc tế**.

---

## Bước 1: Khởi tạo Cơ sở dữ liệu MySQL 8.0 trên TiDB Cloud Starter Free (2 Cluster)

TiDB Cloud Starter cấp miễn phí tối đa **5 cluster Serverless** mỗi tổ chức (mỗi cluster 5 GiB row storage), tương thích giao thức MySQL 8.0 và kết nối trực tiếp được từ **MySQL Workbench 8.0**.

1. Truy cập `https://tidbcloud.com` và đăng nhập bằng tài khoản GitHub hoặc Google (không yêu cầu thẻ thanh toán).
2. **Tạo Cluster 1 (`kpractice-app`) — Lưu trữ dữ liệu chính:**
   - Chọn **Create Cluster** -> Gói **Starter (Serverless, $0/month)**.
   - Region: chọn **Singapore (`ap-southeast-1`)** để có độ trễ thấp nhất về Việt Nam và Render Singapore.
   - Sau khi tạo xong (~30 giây), bấm **Connect** -> Tạo mật khẩu Root -> Chọn driver **Node.js / MySQL**, sao chép thông số `Host`, `Port` (`4000`), `Username`, `Password`.
   - Mở **SQL Editor** trên web TiDB hoặc kết nối từ **MySQL Workbench 8.0** ở máy bạn (nhập Host, Port `4000`, Username, Password và bật mục `SSL: Require` trỏ tới chứng chỉ hệ thống) để chạy lệnh khởi tạo database:
     ```sql
     CREATE DATABASE IF NOT EXISTS kpractice_app
       CHARACTER SET utf8mb4
       COLLATE utf8mb4_unicode_ci;
     ```
   - Chuỗi `DATABASE_URL` Production có dạng:
     `mysql://<user>:<pass>@<host_cluster_1>:4000/kpractice_app?ssl={"rejectUnauthorized":true}`
3. **Tạo Cluster 2 (`kpractice-sandbox`) — Cô lập hoàn toàn cho SQL Judge Sandbox:**
   - Lặp lại bước tạo Cluster gói **Starter ($0/month)** tại cùng Region Singapore (`ap-southeast-1`) với tên `kpractice-sandbox`.
   - Mục đích tách riêng Cluster 2: mọi truy vấn của người dùng trong phòng Lab SQL chỉ chạy trên Cluster 2 (tạo và xóa schema tạm `sbx_<uuid>`), tuyệt đối không chạm được tới dữ liệu tài khoản và lịch FSRS ở Cluster 1.
   - Chuỗi `SANDBOX_DATABASE_URL` Production có dạng:
     `mysql://<user_cluster_2>:<pass_cluster_2>@<host_cluster_2>:4000?ssl={"rejectUnauthorized":true}`

---

## Bước 2: Cấu hình Google Cloud OAuth (`drive.file`) & Gemini API Free Keys

### 2.1. Lấy khóa Gemini API bản Free (Google AI Studio)
1. Truy cập `https://aistudio.google.com/app/apikey` bằng tài khoản Google cá nhân.
2. **KHÔNG** bấm thiết lập Billing hay nạp Prepay; giữ nguyên ở trạng thái **Free Tier (0 USD)**.
3. Tạo 2–3 API Key (có thể tạo thuộc các Project Google Cloud miễn phí khác nhau để tối ưu hạn mức RPM/RPD tách biệt):
   - Key 1 gán vào `GEMINI_API_KEY_PRIMARY` (dùng cho OCR đề thi, RAG Embedding, Tự luận).
   - Key 2 gán vào `GEMINI_API_KEY_SQL` (dùng cho Import HTML DBLab và Gia sư Socratic).

### 2.2. Cấu hình Google OAuth & Google Picker API
1. Truy cập `https://console.cloud.google.com`, tạo Project mới tên `K-Practice`.
2. Vào **APIs & Services -> Library**, tìm và bấm **Enable** cho **Google Picker API** và **Google Drive API**.
3. Vào **APIs & Services -> OAuth consent screen**:
   - Chọn **External**, điền tên ứng dụng `K-Practice` và email hỗ trợ.
   - Ở mục **Scopes**, chỉ thêm các phạm vi không nhạy cảm: `openid`, `email`, `profile`, và `https://www.googleapis.com/auth/drive.file`.
   - Thêm email của bạn (và email bạn học nếu chia sẻ) vào danh sách **Test users** trong thời gian chạy chế độ Testing (giúp bỏ qua quy trình xác minh ứng dụng mà vẫn đăng nhập mượt).
4. Vào **APIs & Services -> Credentials**:
   - Chọn **Create Credentials -> OAuth client ID** (loại *Web application*):
     - *Authorized JavaScript origins:* `http://localhost:3000` và `https://k-practice.onrender.com`
     - *Authorized redirect URIs:* `http://localhost:3000/api/auth/callback/google` và `https://k-practice.onrender.com/api/auth/callback/google`
     - Lưu lại `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET`.
   - Chọn **Create Credentials -> API key** để lấy `NEXT_PUBLIC_GOOGLE_API_KEY` (giới hạn HTTP referrers về 2 domain trên để bảo mật cho Google Picker).

---

## Bước 3: Cấu hình Lưu trữ Ảnh Đề thi 0 Đồng (Không Cần Thẻ)

Để lưu ảnh chụp đề thi gốc phục vụ đối chiếu trên màn hình Hậu kiểm (`/verify`), chọn một trong hai dịch vụ không yêu cầu thẻ tín dụng:

- **Phương án 1 (Khuyến nghị): UploadThing Free (2 GB miễn phí):**
  1. Đăng nhập `https://uploadthing.com` bằng tài khoản GitHub.
  2. Tạo ứng dụng `k-practice`, vào mục **API Keys**, sao chép giá trị `UPLOADTHING_TOKEN`.
- **Phương án 2 (Dự phòng): Supabase Storage Free (1 GB miễn phí):**
  1. Đăng nhập `https://supabase.com` bằng GitHub, tạo Project bất kỳ (chỉ dùng bucket Storage `exam-images` dạng private, không dùng DB Postgres).
  2. Lưu ý: Do gói miễn phí của Supabase có thể tạm dừng sau 7 ngày không truy cập, UploadThing vẫn là lựa chọn ổn định hơn cho lưu ảnh tĩnh.

---

## Bước 4: Triển khai Next.js Full-Stack lên Render Free Web Service

### 4.1. Nội dung Tệp `render.yaml` (Đặt tại gốc Repository)
```yaml
services:
  - type: web
    name: k-practice
    runtime: node
    plan: free
    region: singapore
    branch: main
    buildCommand: NODE_OPTIONS="--max-old-space-size=1536" npm ci --include=dev && NODE_OPTIONS="--max-old-space-size=1536" npx drizzle-kit push --force && NODE_OPTIONS="--max-old-space-size=1536" npm run build
    startCommand: npm run start
    healthCheckPath: /api/health
    envVars:
      - key: NODE_ENV
        value: production
      - key: NODE_OPTIONS
        value: "--max-old-space-size=384"
      - key: GEMINI_MODEL_LITE
        value: gemini-2.5-flash-lite
      - key: GEMINI_MODEL_STANDARD
        value: gemini-2.5-flash
      - key: GEMINI_MODEL_EMBEDDING
        value: text-embedding-004
      - key: GEMINI_BATCH_COOLDOWN_MS
        value: "5000"
      - key: DATABASE_URL
        sync: false
      - key: SANDBOX_DATABASE_URL
        sync: false
      - key: BETTER_AUTH_SECRET
        sync: false
      - key: BETTER_AUTH_URL
        sync: false
      - key: NEXT_PUBLIC_APP_URL
        sync: false
      - key: ENCRYPTION_SECRET
        sync: false
      - key: GEMINI_API_KEY_PRIMARY
        sync: false
      - key: GEMINI_API_KEY_SQL
        sync: false
      - key: GOOGLE_CLIENT_ID
        sync: false
      - key: GOOGLE_CLIENT_SECRET
        sync: false
      - key: NEXT_PUBLIC_GOOGLE_API_KEY
        sync: false
      - key: NEXT_PUBLIC_GOOGLE_APP_ID
        sync: false
      - key: UPLOADTHING_TOKEN
        sync: false
      - key: MCP_SERVER_TOKEN
        sync: false
      - key: CRON_SECRET
        sync: false
```

### 4.2. Các bước bấm Deploy trên Render
1. Truy cập `https://dashboard.render.com` và đăng nhập bằng GitHub (không cần nhập thẻ tín dụng cho gói Free Web Service).
2. Chọn **New + -> Blueprint** (hoặc **Web Service**) -> Kết nối tới repository `K-Practice` trên GitHub.
3. Nếu chọn Web Service thủ công, chọn Region **Singapore**, Instance Type **Free ($0/month)**, Build Command và Start Command giống `render.yaml`.
4. Điền đầy đủ các biến môi trường `sync: false` trong mục **Environment** (bao gồm `NEXT_PUBLIC_APP_URL` và `BETTER_AUTH_URL` trỏ tới URL Render cấp, ví dụ `https://k-practice.onrender.com`).
5. Bấm **Deploy Web Service**. Lần build đầu tiên sẽ tự động đẩy toàn bộ 12 bảng Drizzle MySQL 8.0 (`npx drizzle-kit push --force`) lên TiDB Cloud Cluster #1.
6. Khi trạng thái chuyển sang **Live**, chạy seed data một lần qua Shell hoặc từ máy Local trỏ `DATABASE_URL` về TiDB Cloud:
   ```powershell
   npm run db:seed
   ```

---

## Bước 5: Kích hoạt GitHub Actions, Kết nối Antigravity MCP & Smoke Test

### 5.1. Kích hoạt Cron Job hàng ngày
1. Vào GitHub Repository `K-Practice` -> **Settings -> Secrets and variables -> Actions**.
2. Thêm `RENDER_APP_URL` (`https://k-practice.onrender.com`) và `CRON_SECRET` (khớp giá trị đã điền trên Render).
3. Vào tab **Actions** trên GitHub -> chọn workflow `Daily FSRS & TiDB Keep-Alive Cron` -> bấm **Run workflow** để kiểm tra chạy thử thủ công lần đầu.

### 5.2. Kết nối Google Antigravity với Cổng MCP Production
Trong tệp `.agents/mcp_config.json` của không gian làm việc Antigravity cá nhân, cấu hình trỏ tới `/api/mcp`:
```json
{
  "mcpServers": {
    "k-practice-mcp": {
      "serverUrl": "https://k-practice.onrender.com/api/mcp",
      "headers": {
        "Authorization": "Bearer <MCP_SERVER_TOKEN_CUA_BAN>"
      },
      "timeoutSeconds": 120,
      "tools": {
        "get_weak_topics": { "eager": true },
        "get_daily_study_plan": { "eager": true }
      }
    }
  }
}
```

### 5.3. Checklist Smoke Test 8 hạng mục sau triển khai
1. [ ] `GET https://k-practice.onrender.com/api/health` trả về `200 OK` với `"app_db": "connected"` và `"sandbox_db": "connected"`.
2. [ ] Đăng nhập thành công bằng tài khoản Google và kiểm tra bản ghi xuất hiện trong bảng `users` khi mở bằng MySQL Workbench 8.0 nối vào TiDB Cluster #1.
3. [ ] Truy cập `/dashboard` thấy hiển thị 3 môn học mẫu, khối Pomodoro 25 phút và cảnh báo `Overload` nếu điều chỉnh giảm `Budget`.
4. [ ] Truy cập `/ingest` tải thử 1 ảnh hoặc chọn 1 file PDF từ Google Picker (`drive.file`), thấy câu có `confidence_score < 0.85` xuất hiện ở `/verify` và hiển thị đúng KaTeX.
5. [ ] Mở `/cbt` chạy thử 1 bài thi trộn đa chương toàn màn hình, nộp bài thành công và kiểm tra lưu vào `exam_attempts`.
6. [ ] Mở `/sql-lab`, chạy thử cả 3 bài Seed (`dql`, `dml`, `ddl`): bài `Wrong Answer` hiển thị bảng Diff rõ ràng, bài `Accepted` cập nhật `fsrs_cards`, và kiểm tra trên TiDB Cluster #2 xác nhận **không còn bất kỳ schema `sbx_*` nào tồn dư**.
7. [ ] Mở `/essay` chấm thử 1 câu tự luận kiểm tra trích dẫn câu làm bài + mở khóa thử Cổng Feynman, và thử xuất tệp `.apkg` tại `/anki`.
8. [ ] Gọi công cụ `get_weak_topics` từ Google Antigravity qua `/api/mcp` nhận phản hồi JSON hợp lệ.
