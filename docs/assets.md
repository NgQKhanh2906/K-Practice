# Tài Nguyên Tĩnh & Dữ Liệu Mẫu (Assets & Seed Data) — K-Practice

## 1. Danh sách Icons (`lucide-react`)

Toàn bộ giao diện **K-Practice** sử dụng thống nhất bộ icon vector **Lucide React** (`lucide-react`), tuyệt đối không sử dụng emoji ký tự Unicode.

| Phân khu | Tên Icon (`lucide-react`) | Mục đích hiển thị |
| :--- | :--- | :--- |
| **Điều hướng chính** | `LayoutDashboard`, `BookOpen`, `UploadCloud`, `CheckSquare`, `FileQuestion`, `FileText`, `Database`, `Layers`, `Settings` | 9 mục menu chính trên thanh điều hướng Sidebar |
| **Đếm ngược & Lịch học** | `CalendarClock`, `Flame`, `Timer`, `AlertTriangle`, `RefreshCw`, `Sparkles` | Đồng hồ ngày thi, chuỗi phiên Pomodoro, cảnh báo Overload, tính lại lịch |
| **Số hóa & Hậu kiểm** | `FileUp`, `FolderOpen`, `Eye`, `Check`, `X`, `ZoomIn`, `ChevronLeft`, `ChevronRight` | Tải tệp lên, Google Drive Picker, duyệt/sửa câu hỏi, chuyển ảnh trang |
| **Trắc nghiệm & CBT** | `Flag`, `Clock`, `Shuffle`, `Maximize2`, `CheckCircle2`, `XCircle` | Gắn cờ câu phân vân, bấm giờ, trộn đa chương, toàn màn hình CBT |
| **Tự luận & Feynman** | `Quote`, `BookMarked`, `Lock`, `Unlock`, `Brain`, `MessageSquareQuote` | Trích dẫn bài làm, liên kết trang giáo trình, khóa/mở Cổng Feynman |
| **SQL Lab** | `Play`, `Send`, `Table2`, `KeyRound`, `Link2`, `GripVertical`, `Lightbulb`, `Terminal` | Chạy thử (`Run`), Nộp chấm (`Submit`), Schema bảng, PK/FK, khối Parsons, gợi ý Socratic |
| **Anki & Hệ thống** | `Download`, `FileArchive`, `HardDriveDownload`, `Key` | Xuất `.apkg`, sao lưu `.json`, quản lý BYOK Key |

---

## 2. Cấu hình Fonts & CSS Toán học

- **Google Fonts (`next/font/google` trong `src/app/layout.tsx`):**
  - `Plus_Jakarta_Sans` (subsets: `["latin", "vietnamese"]`, weights: `["400", "500", "600", "700", "800"]`, variable: `--font-sans`).
  - `JetBrains_Mono` (subsets: `["latin", "vietnamese"]`, weights: `["400", "500", "600"]`, variable: `--font-mono`).
- **KaTeX Stylesheet:** Import `katex/dist/katex.min.css` ở root layout; các tệp font `.woff2` của KaTeX được Next.js đóng gói cục bộ từ `node_modules/katex/dist/fonts/` (hoạt động không phụ thuộc CDN ngoài).

---

## 3. Tài nguyên Đồ họa Thiên nhiên & Âm thanh tùy chọn

- **Thư mục `public/images/` & `public/images/nature/`:**
  - `logo-kpractice.png`: Biểu tượng quyển sách mở kết hợp chữ `K` và nhánh lá xanh (`512x512` PNG nền trong suốt) hiển thị trên thanh điều hướng đầu trang (nhấn để chuyển về trang Landing).
  - `nature/hero-meadow-panorama.png` (`16:9`): Toàn cảnh thung lũng nắng sớm với khoảng trời thoáng phía trên cho Hero Landing.
  - `nature/auth-valley-vista.png` (`3:4`): Tranh dọc thung lũng núi hồ dùng cho khung giới thiệu Đăng nhập / Đăng ký.
  - `nature/dashboard-hill-banner.png` (`16:9`): Cảnh đồi núi lam-ngọc dịu làm nền hòa trộn cho Focus Hero trên Dashboard.
  - `nature/empty-subjects-meadow.png` (`4:3`): Minh họa linh vật thiên nhiên mang sổ nhỏ trên đồi cỏ cho trạng thái rỗng Môn học / Dashboard.
  - `nature/empty-verify-sprout.png` (`4:3`): Minh họa linh vật chồi non cầm kính lúp soi giọt sương cho trạng thái rỗng Hậu kiểm.
  - `nature/empty-sql-pond.png` (`4:3`): Minh họa hồ nước pha lê và hàng đá cuội gọn gàng cho trạng thái rỗng SQL Lab.
  - Các tệp SVG dự phòng ban đầu: `empty-sql-lab.svg`, `empty-verify-queue.svg`, `empty-subjects.svg`.
- **Tệp biểu tượng trình duyệt (`public/`):** `favicon.ico` (`32x32` & `48x48`), `icon.png` (`192x192`), `og-cover.png` (`1200x630` px).
- **Âm thanh thông báo (0 KB tệp ngoài):** Dùng Web Audio API (`AudioContext` + `OscillatorNode` tạo 2 nốt nhẹ tần số `523.25 Hz` và `659.25 Hz` trong `300 ms`) để báo hết 1 phiên Pomodoro 25 phút hoặc khi hoàn tất lô OCR dài. Mặc định cung cấp nút bật/tắt âm thanh trong bảng Pomodoro.

---

## 4. Dữ liệu mẫu khởi tạo (Concrete Seed Data — `src/lib/db/seed.ts`)

Dữ liệu mẫu dưới đây được thiết kế hoàn chỉnh để khởi chạy ngay toàn bộ 4 trụ cột sau khi chạy `npm run db:seed`, phục vụ kiểm thử cả Scheduler (`Overload`, ngưỡng 90% vs 95%) và SQL Judge đủ 3 chế độ DQL/DML/DDL.

### 4.1. Danh sách 3 Môn học mẫu (`subjects`)

| Mã nội bộ | Tên môn học | Ngày thi (`exam_date` tính từ ngày seed) | `buffer_days` | `severity_weight` | `daily_unit_minutes` | `mastery_score` | Mã màu |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `subj_csdl` | Cơ sở dữ liệu (PTIT) | `+10 ngày` (nằm trong 14 ngày cuối -> kích hoạt `R_target = 0.95`) | `2` | `1.40` | `5` | `0.35` | `#2563EB` |
| `subj_mmt` | Mạng máy tính | `+21 ngày` (giai đoạn chuẩn -> `R_target = 0.90`) | `2` | `1.20` | `3` | `0.50` | `#0D9488` |
| `subj_trr2` | Toán rời rạc 2 | `+35 ngày` (giai đoạn chuẩn -> `R_target = 0.90`) | `3` | `1.10` | `4` | `0.60` | `#7C3AED` |

### 4.2. Ba Câu hỏi Trắc nghiệm mẫu có công thức LaTeX (`study_items`, `item_type = 'mcq'`)

1. **Câu 1 (Môn `subj_trr2`, chủ đề `Đồ thị Euler & Hamilton`):**
   - `question_markdown`: `"Cho đồ thị vô hướng liên thông $G = (V, E)$ có $|V| = 7$ đỉnh. Điều kiện cần và đủ để $G$ có chu trình Euler là gì?"`
   - `options`: `["Mọi đỉnh của $G$ đều có bậc chẵn", "Có đúng 2 đỉnh bậc lẻ và các đỉnh còn lại bậc chẵn", "Tổng bậc của mọi đỉnh bằng $2|E|$", "Đồ thị $G$ có bậc mỗi đỉnh $\\deg(v) \\ge \\frac{|V|}{2}$"]`
   - `correct_answer`: `0`
   - `explanation`: `"Theo định lý Euler cho đồ thị vô hướng liên thông: $G$ có chu trình Euler khi và chỉ khi mọi đỉnh đều có bậc chẵn. Nếu có đúng 2 đỉnh bậc lẻ thì chỉ có đường đi Euler."`
   - `confidence_score`: `0.98`, `is_verified`: `true`

2. **Câu 2 (Môn `subj_mmt`, chủ đề `Chia mạng con IPv4`):**
   - `question_markdown`: `"Một mạng lớp C có địa chỉ `192.168.10.0/24` được chia thành các mạng con với mặt nạ `/27`. Số lượng mạng con tối đa và số địa chỉ IP khả dụng (usable hosts) trên mỗi mạng con lần lượt là:"`
   - `options`: `["$2^3 = 8$ mạng con, mỗi mạng $2^5 - 2 = 30$ host", "$2^4 = 16$ mạng con, mỗi mạng $2^4 - 2 = 14$ host", "$2^3 = 8$ mạng con, mỗi mạng $2^5 = 32$ host", "$2^5 = 32$ mạng con, mỗi mạng $2^3 - 2 = 6$ host"]`
   - `correct_answer`: `0`
   - `explanation`: `"Mượn $27 - 24 = 3$ bit làm subnet nên có $2^3 = 8$ mạng con. Còn lại $32 - 27 = 5$ bit làm host, trừ 2 địa chỉ (Network ID và Broadcast) nên mỗi subnet có $2^5 - 2 = 30$ host."`
   - `confidence_score`: `0.96`, `is_verified`: `true`

3. **Câu 3 (Môn `subj_csdl`, chủ đề `Chuẩn hóa & Phụ thuộc hàm`):**
   - `question_markdown`: `"Cho lược đồ quan hệ $R(A, B, C, D)$ với tập phụ thuộc hàm $F = \\{A \\rightarrow B,\\ B \\rightarrow C,\\ C \\rightarrow D\\}$. Khóa ứng viên duy nhất của $R$ là gì và $R$ đang đạt dạng chuẩn cao nhất nào?"`
   - `options`: `["Khóa $A$, đạt chuẩn 2NF nhưng chưa đạt 3NF", "Khóa $A$, đạt chuẩn 3NF", "Khóa $AB$, đạt chuẩn 1NF", "Khóa $A$, đạt chuẩn BCNF"]`
   - `correct_answer`: `0`
   - `explanation`: `"Bao đóng $A^+ = \\{A, B, C, D\\}$ nên $A$ là khóa duy nhất (không có phụ thuộc bộ phận nên đạt 2NF). Tuy nhiên có phụ thuộc bắc cầu $A \\rightarrow B \\rightarrow C$ (với $B, C$ không phải thuộc tính khóa) nên vi phạm 3NF."`
   - `confidence_score`: `0.81`, `is_verified`: `false` *(Dùng để kiểm thử hiển thị câu cần duyệt trên màn hình Hậu kiểm)*

### 4.3. Hai Đoạn văn RAG (`document_chunks`) & Hai Câu Tự luận kèm Checklist (`item_type = 'essay'`)

1. **Chunk & Câu tự luận 1 (Môn `subj_csdl`, chủ đề `Giao dịch & ACID`):**
   - **Chunk gốc (`chunk_csdl_01`, trang `42`):** `"Trong hệ quản trị CSDL, một giao dịch (Transaction) phải đảm bảo 4 tính chất ACID. Atomicity (Tính nguyên tố) đảm bảo mọi thao tác trong giao dịch hoặc thành công toàn bộ hoặc hủy bỏ (Rollback) toàn bộ. Consistency (Tính nhất quán) đảm bảo giao dịch đưa CSDL từ trạng thái hợp lệ này sang trạng thái hợp lệ khác tuân thủ mọi ràng buộc toàn vẹn. Isolation (Tính cô lập) đảm bảo các giao dịch thực thi đồng thời không làm sai lệch trạng thái trung gian của nhau. Durability (Tính bền vững) đảm bảo kết quả sau khi Commit được lưu vĩnh viễn ngay cả khi mất điện."`
   - **Đề tự luận (`essay_csdl_01`):** `"Phân tích vai trò của 4 tính chất ACID trong giao dịch cơ sở dữ liệu và lấy ví dụ minh họa trên bài toán chuyển khoản ngân hàng."`
   - **Checklist (`rubric_checklist` — 4 ý chính):**
     1. `key_concept`: `"Atomicity (Nguyên tố): thực hiện trọn vẹn hoặc Rollback toàn bộ nếu lỗi giữa chừng (ví dụ trừ tiền A nhưng chưa cộng B thì phải hoàn lại cho A)."` | `point_weight`: `0.25` | `source_page`: `42`
     2. `key_concept`: `"Consistency (Nhất quán): tổng tiền hoặc ràng buộc toàn vẹn (số dư >= 0, khóa ngoại) phải đúng trước và sau giao dịch."` | `point_weight`: `0.25` | `source_page`: `42`
     3. `key_concept`: `"Isolation (Cô lập): hai giao dịch chuyển khoản đồng thời vào cùng một tài khoản không gây ghi đè sai số dư (tránh Dirty Read / Lost Update)."` | `point_weight`: `0.25` | `source_page`: `42`
     4. `key_concept`: `"Durability (Bền vững): sau khi hệ thống báo Commit thành công, dữ liệu phải được ghi bền vào đĩa (redo log) kể cả khi sập nguồn."` | `point_weight`: `0.25` | `source_page`: `42`

2. **Chunk & Câu tự luận 2 (Môn `subj_mmt`, chủ đề `Bắt tay 3 bước TCP`):**
   - **Chunk gốc (`chunk_mmt_01`, trang `18`):** `"Giao thức TCP thiết lập kết nối tin cậy bằng quy trình bắt tay 3 bước (3-way handshake). Bước 1, Client gửi gói tin cờ SYN=1 kèm số thứ tự khởi tạo seq=x. Bước 2, Server phản hồi gói SYN=1, ACK=1 với ack=x+1 và số thứ tự riêng seq=y. Bước 3, Client gửi lại gói ACK=1 với ack=y+1, sau đó hai bên chuyển sang trạng thái ESTABLISHED để truyền dữ liệu."`
   - **Đề tự luận (`essay_mmt_01`):** `"Trình bày chi tiết quy trình bắt tay 3 bước (3-way handshake) của TCP kèm các cờ điều khiển và số thứ tự (seq, ack)."`
   - **Checklist (`rubric_checklist` — 4 ý chính):**
     1. `key_concept`: `"Bước 1 (Client -> Server): gửi phân đoạn với cờ SYN=1 và chọn số thứ tự ban đầu seq=x."` | `point_weight`: `0.25` | `source_page`: `18`
     2. `key_concept`: `"Bước 2 (Server -> Client): phản hồi phân đoạn có cờ SYN=1, ACK=1, giá trị ack=x+1 và số thứ tự của Server seq=y."` | `point_weight`: `0.25` | `source_page`: `18`
     3. `key_concept`: `"Bước 3 (Client -> Server): xác nhận bằng cờ ACK=1 và ack=y+1 (seq=x+1)."` | `point_weight`: `0.25` | `source_page`: `18`
     4. `key_concept`: `"Kết quả: cả hai đầu chuyển sang trạng thái ESTABLISHED để bắt đầu truyền dữ liệu song công tin cậy."` | `point_weight`: `0.25` | `source_page`: `18`

### 4.4. Ba Bài tập SQL mẫu đủ 3 chế độ DQL / DML / DDL chuẩn MySQL 8.0 (`item_type = 'sql'`)

#### Bài SQL 1 — Chế độ `dql` (`taxonomy_tag`: `02_aggregation`, tham khảo `DEMO-003` của `db-pshit`)
- **Tiêu đề:** `SQL-DEMO-003: Tính tổng doanh thu theo từng khách hàng`
- **Đề bài:** Cho hai bảng `customers` và `orders`. Viết câu lệnh SQL liệt kê `customer_id`, `full_name` và `total_revenue` (tổng `total_amount` của các đơn hàng có trạng thái `'COMPLETED'`) của từng khách hàng. Những khách hàng chưa có đơn hoàn tất nào vẫn phải hiển thị với `total_revenue = 0`. Sắp xếp kết quả theo `total_revenue` giảm dần, nếu bằng nhau thì theo `customer_id` tăng dần.
- **`grading_mode`:** `dql` | **`check_order`:** `true` | **`strict_column_names`:** `true`
- **`setup_ddl_sql`:**
  ```sql
  CREATE TABLE customers (
    customer_id INT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL
  );
  CREATE TABLE orders (
    order_id INT PRIMARY KEY,
    customer_id INT NOT NULL,
    total_amount DECIMAL(12, 2) NOT NULL,
    status VARCHAR(20) NOT NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
  );
  ```
- **`seed_dml_sql`:**
  ```sql
  INSERT INTO customers (customer_id, full_name) VALUES
    (1, 'Nguyen Van An'),
    (2, 'Tran Thi Binh'),
    (3, 'Le Hoang Cuong');
  INSERT INTO orders (order_id, customer_id, total_amount, status) VALUES
    (101, 1, 500000.00, 'COMPLETED'),
    (102, 1, 250000.00, 'COMPLETED'),
    (103, 2, 900000.00, 'CANCELLED'),
    (104, 2, 300000.00, 'COMPLETED');
  ```
- **`reference_sql`:**
  ```sql
  SELECT
    c.customer_id,
    c.full_name,
    COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.total_amount ELSE 0 END), 0) AS total_revenue
  FROM customers c
  LEFT JOIN orders o ON c.customer_id = o.customer_id
  GROUP BY c.customer_id, c.full_name
  ORDER BY total_revenue DESC, c.customer_id ASC;
  ```
- **`parsons_blocks` (kèm 1 khối nhiễu `is_distractor = true`):**
  1. `"SELECT c.customer_id, c.full_name, COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.total_amount ELSE 0 END), 0) AS total_revenue"` (thứ tự 1)
  2. `"FROM customers c"` (thứ tự 2)
  3. `"LEFT JOIN orders o ON c.customer_id = o.customer_id"` (thứ tự 3)
  4. `"INNER JOIN orders o ON c.customer_id = o.customer_id"` (`is_distractor: true`)
  5. `"GROUP BY c.customer_id, c.full_name"` (thứ tự 4)
  6. `"ORDER BY total_revenue DESC, c.customer_id ASC;"` (thứ tự 5)

#### Bài SQL 2 — Chế độ `dml` (`taxonomy_tag`: `01_modification`, tham khảo `DEMO-008` của `db-pshit`)
- **Tiêu đề:** `SQL-DEMO-008: Tăng lương 10% cho nhân viên phòng IT có thâm niên`
- **Đề bài:** Cho bảng `employees`. Viết câu lệnh `UPDATE` tăng lương (`salary`) thêm `10%` cho các nhân viên thuộc phòng `'IT'` có năm vào làm (`hire_year`) trước năm `2023`.
- **`grading_mode`:** `dml` | **`target_tables`:** `["employees"]`
- **`setup_ddl_sql`:**
  ```sql
  CREATE TABLE employees (
    emp_id INT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    department VARCHAR(50) NOT NULL,
    hire_year INT NOT NULL,
    salary DECIMAL(12, 2) NOT NULL
  );
  ```
- **`seed_dml_sql`:**
  ```sql
  INSERT INTO employees (emp_id, full_name, department, hire_year, salary) VALUES
    (1, 'Pham Minh Duc', 'IT', 2021, 20000000.00),
    (2, 'Hoang Lan Anh', 'IT', 2024, 15000000.00),
    (3, 'Vu Tien Dung', 'HR', 2020, 18000000.00);
  ```
- **`reference_sql`:**
  ```sql
  UPDATE employees
  SET salary = salary * 1.10
  WHERE department = 'IT' AND hire_year < 2023;
  ```
- **`parsons_blocks`:**
  1. `"UPDATE employees"` (thứ tự 1)
  2. `"SET salary = salary * 1.10"` (thứ tự 2)
  3. `"WHERE department = 'IT' AND hire_year < 2023;"` (thứ tự 3)
  4. `"WHERE department = 'IT' OR hire_year < 2023;"` (`is_distractor: true`)

#### Bài SQL 3 — Chế độ `ddl` (`taxonomy_tag`: `01_modification`, tham khảo `DEMO-012` của `db-pshit`)
- **Tiêu đề:** `SQL-DEMO-012: Tạo bảng hệ thống quản lý đơn hàng`
- **Đề bài:** Viết lệnh DDL tạo hai bảng sau theo chuẩn MySQL 8.0:
  - Bảng `users`: `user_id INT` (khóa chính), `email VARCHAR(150)` (không được NULL và duy nhất `UNIQUE`).
  - Bảng `purchase_orders`: `order_id INT` (khóa chính), `user_id INT` (không NULL, khóa ngoại tham chiếu `users(user_id)`), `total_price DECIMAL(12,2)` (không NULL, kiểm tra `total_price >= 0`).
- **`grading_mode`:** `ddl`
- **`setup_ddl_sql`:** `""` (bài DDL tự khởi tạo trên schema trống)
- **`seed_dml_sql` (bộ test ràng buộc chạy sau khi tạo bảng):**
  ```json
  {
    "expected_tables": ["users", "purchase_orders"],
    "valid_inserts": [
      "INSERT INTO users (user_id, email) VALUES (1, 'sv1@ptit.edu.vn');",
      "INSERT INTO purchase_orders (order_id, user_id, total_price) VALUES (10, 1, 150000.00);"
    ],
    "invalid_inserts_must_fail": [
      "INSERT INTO users (user_id, email) VALUES (2, 'sv1@ptit.edu.vn');",
      "INSERT INTO purchase_orders (order_id, user_id, total_price) VALUES (11, 999, 50000.00);",
      "INSERT INTO purchase_orders (order_id, user_id, total_price) VALUES (12, 1, -100.00);"
    ]
  }
  ```
- **`reference_sql`:**
  ```sql
  CREATE TABLE users (
    user_id INT PRIMARY KEY,
    email VARCHAR(150) NOT NULL UNIQUE
  );

  CREATE TABLE purchase_orders (
    order_id INT PRIMARY KEY,
    user_id INT NOT NULL,
    total_price DECIMAL(12, 2) NOT NULL,
    CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(user_id),
    CONSTRAINT chk_total_price CHECK (total_price >= 0)
  );
  ```
- **`parsons_blocks`:**
  1. `"CREATE TABLE users ( user_id INT PRIMARY KEY, email VARCHAR(150) NOT NULL UNIQUE );"` (thứ tự 1)
  2. `"CREATE TABLE purchase_orders ("` (thứ tự 2)
  3. `"order_id INT PRIMARY KEY, user_id INT NOT NULL, total_price DECIMAL(12, 2) NOT NULL,"` (thứ tự 3)
  4. `"CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(user_id),"` (thứ tự 4)
  5. `"CONSTRAINT chk_total_price CHECK (total_price >= 0) );"` (thứ tự 5)
  6. `"CONSTRAINT fk_orders_user FOREIGN KEY (order_id) REFERENCES users(user_id),"` (`is_distractor: true`)
