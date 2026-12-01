# Đặc Tả Chức Năng & Nghiệp Vụ Hệ Thống (System Specification) — K-Practice

## 1. Yêu cầu chức năng (Functional Requirements)

### FR-01: Xác thực, Cấu hình Gemini Free Keys (BYOK) và Quản lý Môn học
- **FR-01.1 — Đăng nhập & Phân quyền tối thiểu:**
  - Hỗ trợ đăng nhập qua Email/Mật khẩu và Google OAuth (Better Auth lưu session trên MySQL 8.0).
  - Quyền Google OAuth chỉ xin phạm vi cơ bản (`openid`, `email`, `profile`) và quyền không nhạy cảm `https://www.googleapis.com/auth/drive.file` để người dùng chọn đích danh tệp trên Google Drive qua Google Picker. Tuyệt đối không xin phạm vi `drive` hoặc `drive.readonly`.
- **FR-01.2 — Quản lý đa khóa Gemini API Free (BYOK & Key Rotation):**
  - Trang Cài đặt cho phép người dùng nhập tối đa 3 khóa `GEMINI_API_KEY` miễn phí cá nhân (ví dụ: Khóa cho OCR/RAG, Khóa cho SQL/Taxonomy, Khóa dự phòng).
  - Các khóa được mã hóa bằng thuật toán `AES-256-GCM` trước khi lưu vào MySQL (hoặc dùng biến môi trường máy chủ cho chủ hệ thống nếu người dùng chưa nhập khóa riêng).
  - Không bao giờ trả nguyên văn khóa API về trình duyệt; giao diện chỉ hiển thị 4 ký tự cuối (`****abcd`).
- **FR-01.3 — Quản lý Môn học & Tham số kỳ thi:**
  - Cho phép tạo, sửa, xóa mềm/cứng môn học với các thuộc tính: `name`, `code`, `exam_date` (ngày thi), `buffer_days` (số ngày đệm ôn đề tổng hợp trước thi, mặc định 2 ngày, khoảng 0–7), `severity_weight` (trọng số mức độ nghiêm trọng từ `0.8` đến `1.5`), `daily_unit_minutes` (thời lượng trung bình 1 đơn vị bài học, mặc định 3 phút), `color` (mã màu nhận diện).
  - Tự động tính `mastery_score` (thang `0.00`–`1.00`) từ tỷ lệ câu hỏi/bài tập đã đạt trạng thái ổn định trên tổng số mục học tập của môn đó.

---

### FR-02: Pipeline Số hóa Tài liệu Đa phương thức & Hậu kiểm
- **FR-02.1 — Tiếp nhận nguồn tài liệu đa dạng:**
  - Hỗ trợ 5 loại nguồn: `image` (PNG/JPG/WebP ảnh chụp đề), `pdf` (PDF văn bản hoặc PDF scan), `docx` (tài liệu Microsoft Word), `gdrive` (chọn file PDF/Docs/ảnh qua Google Picker), và `html_dblab` (tệp HTML đề bài SQL theo cấu trúc hệ thống DBLab PTIT / `db-pshit`).
  - Hỗ trợ nạp một hoặc nhiều tệp vào hàng đợi xử lý nền (Ingestion Queue) có thanh tiến trình từng bước.
- **FR-02.2 — Tiền xử lý không tốn token AI (Zero-Token Pre-parsing):**
  - Với tệp `.docx`: Chạy `@aidalinfo/office-to-markdown` trên server Node.js để bảo toàn bảng biểu và chuyển trực tiếp công thức toán OMML sang định dạng LaTeX (`$...$`, `$$...$$`) trước khi phân tách câu hỏi. Với ảnh công thức MathType OLE nhúng không có OMML, trích xuất ảnh đó để gửi qua Gemini Vision Free.
  - Với tệp `.pdf`: Chạy `pdfjs-dist` đọc kiểm tra lớp văn bản. Nếu mật độ ký tự hợp lệ trên mỗi trang đạt ngưỡng văn bản (`>= 80 ký tự/trang`), trích xuất văn bản sạch kèm số trang để gửi cho AI dưới dạng text (tiết kiệm 70–80% hạn mức token). Chỉ chuyển trang thành ảnh/PDF gửi Gemini Vision Free khi là bản scan.
  - Tài liệu PDF vượt quá 20 trang tự động chia thành từng lô 10–15 trang, mỗi lô cách nhau thời gian chờ `cooldown_ms = 5000` (có thể cấu hình) để tuân thủ giới hạn RPM của Gemini Free Tier.
- **FR-02.3 — Trích xuất JSON chuẩn hóa & Hàng đợi Hậu kiểm (Human-in-the-Loop):**
  - Dùng Vercel AI SDK `generateObject` kết hợp Zod Schema ép AI trả về danh sách câu hỏi gồm: `item_type` (`mcq` hoặc `essay`), `question_markdown`, `options` (mảng 4 phần tử cho MCQ), `correct_answer`, `explanation`, `topic_tag`, `source_page`, và `confidence_score` (`0.00` đến `1.00`).
  - Các mục có `confidence_score < 0.85`, thiếu đáp án đúng, hoặc có lỗi cú pháp dấu ngoặc LaTeX sẽ được gắn cờ `is_verified = false` và đưa vào **Màn hình Hậu kiểm**.
  - Giao diện Hậu kiểm chia đôi màn hình (Split-View): bên trái hiển thị ảnh chụp/nội dung trang gốc, bên phải là biểu mẫu chỉnh sửa trực tiếp có xem trước công thức KaTeX theo thời gian thực để người dùng duyệt nhanh hoặc sửa trong vài giây trước khi bấm **Duyệt nhập kho (`is_verified = true`)**.

---

### FR-03: Ngân hàng Trắc nghiệm, KaTeX & Phòng thi (bao gồm Interleaved CBT Mode)
- **FR-03.1 — Hiển thị Toán học & Quản lý Ngân hàng Trắc nghiệm:**
  - Mọi câu hỏi và phương án được dựng công thức bằng **KaTeX** (nhanh, tương thích SSR); tự động bắt lỗi cú pháp LaTeX khi nhập tay hoặc hậu kiểm để tránh vỡ khung giao diện.
  - Hỗ trợ lọc theo môn học, thẻ chủ đề (`topic_tag`), trạng thái duyệt (`is_verified`) và trạng thái trí nhớ FSRS (`new`, `learning`, `review`, `relearning`).
- **FR-03.2 — Bộ tạo đề 4 chế độ thi:**
  1. **Luyện theo chương / chủ đề:** Chọn chủ đề cụ thể, hiển thị đáp án và lời giải KaTeX ngay sau khi chọn từng câu.
  2. **Đề thi thử chuẩn (Mock Exam):** Bốc câu theo ma trận số lượng/độ khó, xáo trộn thứ tự câu và thứ tự phương án A/B/C/D, có đồng hồ đếm ngược, cho phép gắn cờ câu phân vân và bảng điều hướng câu hỏi (Question Navigator Grid); chỉ chấm điểm và hiện lời giải sau khi nộp bài.
  3. **Đề đánh điểm yếu (Weakness Drill):** Tự động ưu tiên bốc các câu có số lần quên (`lapses`) cao nhất hoặc xác suất nhớ lại $R(t)$ thấp nhất theo FSRS.
  4. **Phòng thi trộn đa chương (Interleaved CBT Mode — Tính năng bổ sung 1):** Giao diện toàn màn hình (ẩn thanh điều hướng chính để tập trung tối đa như phòng thi thật), bắt buộc trộn ngẫu nhiên câu hỏi từ tối thiểu 2 chương/chủ đề khác nhau (hoặc trộn nhiều dạng trong cùng môn) để ngăn não bộ đoán công thức theo quán tính vị trí chương. Kết quả làm bài ghi đầy đủ vào `exam_attempts` và cập nhật `fsrs_cards`.

---

### FR-04: Tự luận RAG Tiếng Việt, Chấm Checklist Dẫn chứng & Cổng Feynman
- **FR-04.1 — Kho tri thức RAG tiếng Việt trên MySQL 8.0:**
  - Toàn bộ văn bản từ tài liệu đã nạp được tách theo tiêu đề/đoạn (`500–800 ký tự`, phần gối đầu `100 ký tự`), lưu vào bảng `document_chunks` kèm `page_number`, `heading_path`.
  - Tạo vector embedding (768 chiều) bằng model embedding Free của Gemini (gọi theo lô `embedMany` có độ trễ tránh vượt RPM), lưu vào cột `embedding` dạng `JSON` và đánh chỉ mục toàn văn `FULLTEXT INDEX(content)`.
  - Thực thi **Hybrid Search** trong cùng môn học: chạy truy vấn `MATCH(content) AGAINST(? IN NATURAL LANGUAGE MODE)` trên MySQL để lấy top ứng viên từ khóa, đồng thời tính Cosine Similarity trong Node.js trên tập chunk của môn đó, hợp nhất xếp hạng bằng thuật toán Reciprocal Rank Fusion (RRF, hằng số `k = 60`).
- **FR-04.2 — Tách & Sinh câu hỏi tự luận kèm Checklist ý chính:**
  - Cho phép tách câu hỏi từ đề cương tự luận có sẵn hoặc sinh bộ câu hỏi tự luận mới dựa trên các chunk tìm được từ Hybrid Search.
  - Mỗi câu tự luận bắt buộc lưu kèm **Checklist 3–6 ý chính** (`rubric_checklist`), trong đó mỗi ý gắn chặt `point_weight`, `key_concept` và danh sách `source_chunk_ids` + `source_page` để người học bấm xem ngay đoạn giáo trình gốc.
- **FR-04.3 — Chấm tự luận có hiệu chỉnh (Evidence-Grounded Analytic Checklist):**
  - Người học nhập câu trả lời tự luận (hoặc gõ dàn ý). AI không được phép cho điểm cảm tính tổng quát mà phải chấm **từng ý trong Checklist** theo đúng 3 mức:
    - `full` (Đạt đầy đủ — 100% trọng số ý)
    - `partial` (Đạt một phần — 50% trọng số ý)
    - `missing` (Thiếu hoặc sai bản chất — 0%)
  - Với mỗi ý đạt `full` hoặc `partial`, AI bắt buộc trích dẫn nguyên văn câu chữ trong bài làm của người học làm bằng chứng; nếu không trích dẫn được câu hợp lệ thì không được chấm `full`.
  - **Vòng tự đối chiếu chống lạm phát điểm:** Nếu tổng điểm AI chấm dưới `70%` hoặc có bất kỳ ý nào đạt `partial`, giao diện tự động mở song song khung Đáp án chuẩn & Nguồn giáo trình để người học tự xác nhận nút đánh giá FSRS cuối cùng (`Again` / `Hard` / `Good` / `Easy`).
- **FR-04.4 — Cổng Tự giải thích kiểu Feynman (Feynman Self-Explanation Gate — Tính năng bổ sung 2):**
  - Áp dụng thống nhất cho **cả Trắc nghiệm, Tự luận và SQL Lab** khi thẻ rơi vào trạng thái **leech card** (được định nghĩa khi `lapses >= 2` hoặc người dùng vừa trả lời sai liên tiếp 2 lần gần nhất trên cùng thẻ đó).
  - Trước khi cho phép xem đáp án đúng / lời giải mẫu / SQL tham chiếu, hệ thống khóa nút mở lời giải và hiển thị khung **Cổng Feynman**, yêu cầu người học gõ tối thiểu 2 câu (tối thiểu 40 ký tự) trả lời câu hỏi: *"Vì sao hướng làm/đáp án vừa chọn lại sai và bản chất đúng ở đây là gì?"*.
  - Sau khi người học gửi giải thích, AI phản hồi ngắn gọn chỉ ra mắt xích lập luận đúng hoặc bị đứt gãy (lưu nội dung vào `review_logs.feynman_explanation`), đồng thời mở khóa lời giải chuẩn.

---

### FR-05: Phòng Lab Thực Hành SQL Chuyên Sâu (Theo DBLab PTIT & `db-pshit`)
- **FR-05.1 — Hệ thống 10 nhóm Taxonomy SQL chuẩn hóa:**
  Mọi bài tập SQL được phân loại vào đúng 1 trong 10 nhãn kỹ thuật sau (kế thừa chuẩn từ `thanhtrnnn/db-pshit`):
  1. `01_modification` — Thao tác DML/DDL (`INSERT`, `UPDATE`, `DELETE`, `CREATE TABLE`, `ALTER TABLE`, Constraints)
  2. `02_aggregation` — Hàm tổng hợp (`GROUP BY`, `COUNT`, `SUM`, `AVG`, `MIN`, `MAX`)
  3. `03_grouping_having` — Nhóm & Lọc nhóm (`GROUP BY + HAVING`, Top-N mỗi nhóm, Window Functions)
  4. `04_pivoting` — Biến đổi hàng-cột (`CASE WHEN` trong `SELECT`, conditional aggregation)
  5. `05_set_operations` — Phép toán tập hợp (`UNION`, `UNION ALL`, `INTERSECT`, `EXCEPT`)
  6. `06_relational_division` — Phép chia quan hệ (`NOT EXISTS` kép, `ALL`)
  7. `07_complex_join` — Kết nối phức tạp (`SELF JOIN`, Range Join, Correlated Subqueries)
  8. `08_filtering` — Lọc & Xử lý chuỗi/thời gian (`DATE_FORMAT`, `DATEDIFF`, `LIKE`, `REGEXP`, `BETWEEN`)
  9. `09_retrieval` — Truy vấn cơ bản (`SELECT`, `INNER/LEFT JOIN` đơn giản, `WHERE`, `ORDER BY`)
  10. `10_complex` — Tổng hợp đa kỹ thuật (CTE `WITH`, Window Functions kết hợp Subquery lồng nhau)
- **FR-05.2 — Nhập đề bài SQL đa nguồn:**
  - **Import `.html` DBLab / `db-pshit`:** Tải lên 1 hoặc nhiều tệp `.html` đề bài từ hệ thống DBLab PTIT. Bộ parser Node.js (`cheerio`) bóc tách tiêu đề, mã bài, nội dung mô tả, bảng dữ liệu mẫu (HTML tables) và ảnh mô tả lược đồ (nếu có).
  - **Sinh kịch bản Sandbox tự kiểm chứng:** Với đề bài vừa nhập (từ HTML, ảnh chụp hoặc nhập tay), AI sinh kịch bản `setup_ddl_sql` (tạo bảng MySQL 8.0), `seed_dml_sql` (dữ liệu mẫu + test ẩn), `reference_sql` (lời giải chuẩn), gán nhãn `taxonomy_tag` (1–10), xác định `grading_mode` (`dql`/`dml`/`ddl`) và mảng khối `parsons_blocks`. Trước khi lưu, hệ thống **tự động chạy thử `setup_ddl_sql` + `seed_dml_sql` + `reference_sql` trên Sandbox MySQL 8.0** để xác nhận 100% không lỗi cú pháp và sinh đúng dữ liệu đầu ra mong muốn.
- **FR-05.3 — SQL Judge Sandbox MySQL 8.0 đủ 3 chế độ (DQL / DML / DDL):**
  - Mọi lượt chạy thử (`Run Query`) hoặc nộp bài (`Submit Judge`) đều thực thi trên kết nối Sandbox tách biệt (`SANDBOX_DATABASE_URL`):
    - Tạo schema tạm độc nhất `CREATE DATABASE sbx_<uuid> CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`.
    - Thực thi lần lượt `setup_ddl_sql` -> `seed_dml_sql` -> truy vấn của người dùng (hoặc tách thành 2 lần chạy sạch riêng biệt cho bài làm của người dùng và `reference_sql` khi chấm DQL/DML/DDL).
    - Áp dụng giới hạn bảo vệ: từ chối các lệnh bị cấm (`DROP DATABASE`, `CREATE USER`, `GRANT`, `SHUTDOWN`, `LOAD DATA`, `INTO OUTFILE`, `SLEEP()`, `BENCHMARK()`), giới hạn thời gian truy vấn `MAX_EXECUTION_TIME(3000)` (3 giây) và giới hạn trả về tối đa 500 dòng.
    - Cuối cùng luôn nằm trong khối `finally`: thực thi `DROP DATABASE IF EXISTS sbx_<uuid>;` để giải phóng hoàn toàn dữ liệu tạm.
  - **Quy tắc chấm theo 3 chế độ:**
    - **Chế độ `dql` (`SELECT`):** So sánh Result Set thực tế với Result Set của `reference_sql`. Kiểm tra khớp tên cột (tùy chọn nhạy hoa/thường theo cờ `strict_column_names`), số lượng dòng, giá trị từng ô (chuẩn hóa số thực/ngày tháng). Nếu cờ `check_order = false`, sắp xếp chuẩn hóa các dòng trước khi đối chiếu để người học viết khác thứ tự vẫn đạt; nếu `check_order = true`, đối chiếu đúng thứ tự từng dòng. Kết quả trả về trạng thái `Accepted`, `Wrong Answer` (kèm bảng Diff tô màu dòng/cột sai lệch), `Syntax Error` hoặc `Time Limit Exceeded`.
    - **Chế độ `dml` (`INSERT` / `UPDATE` / `DELETE`):** Khởi tạo DB sạch -> chạy lệnh DML của người dùng -> lấy ảnh chụp (snapshot `SELECT * FROM <target_tables> ORDER BY ...`) và đối chiếu với ảnh chụp sau khi chạy `reference_sql` trên một DB sạch giống hệt.
    - **Chế độ `ddl` (`CREATE TABLE` / `ALTER TABLE`):** Chạy lệnh DDL của người dùng trên schema trống -> truy vấn `INFORMATION_SCHEMA.COLUMNS`, `INFORMATION_SCHEMA.TABLE_CONSTRAINTS` và `INFORMATION_SCHEMA.KEY_COLUMN_USAGE` để xác minh tên bảng, kiểu dữ liệu, `PRIMARY KEY`, `FOREIGN KEY` (kèm bảng tham chiếu), `NOT NULL`, `UNIQUE`, `CHECK` -> chạy thêm bộ kiểm thử DML ràng buộc (test case hợp lệ phải thành công, test case vi phạm khóa ngoại/khóa chính/null phải bị MySQL từ chối đúng lỗi).
- **FR-05.4 — Giao diện SQL IDE, 3 nấc Sư phạm & Gia sư Socratic:**
  - **IDE thích ứng thiết bị:** Màn hình `>= 768px` dùng **Monaco Editor** (hỗ trợ SQL syntax highlighting, gợi ý tên bảng/cột của bài hiện tại); màn hình `< 768px` tự động chuyển sang **CodeMirror 6**.
  - **Schema Explorer Sidebar:** Hiển thị cây bảng, cột, kiểu dữ liệu, biểu tượng `PK`/`FK` và nút xem trước 5 dòng dữ liệu mẫu của bài đang làm.
  - **3 chế độ làm bài (Scaffolding):**
    - *Mức 1 — SQL Parsons:* Giao diện kéo-thả (hoặc bấm chọn theo thứ tự) sắp xếp các mệnh đề/dòng SQL đã xáo trộn (có kèm 1–2 khối nhiễu) thành truy vấn hoàn chỉnh.
    - *Mức 2 — Faded SQL:* Hiển thị khung cấu trúc câu lệnh SQL với các ô trống tại vị trí mấu chốt (điều kiện `ON`, biểu thức `HAVING`, phép nối, điều kiện `NOT EXISTS`).
    - *Mức 3 — Free Coding:* Tự viết toàn bộ câu lệnh SQL và chấm điểm qua SQL Judge.
  - **Gia sư AI Socratic 3 nấc:** Khóa lời giải mẫu (`reference_sql`) cho tới khi người dùng qua ít nhất 3 lượt gợi ý (trừ khi đã nộp `Accepted`): *Nấc 1* gợi ý xác định bảng và khóa nối; *Nấc 2* gợi ý kỹ thuật nhóm/lọc hoặc lỗi biên (`NULL`, trùng dòng khi `JOIN`, điều kiện `HAVING` vs `WHERE`); *Nấc 3* cung cấp dàn ý mã giả SQL.

---

### FR-06: Đếm ngược Ngày thi, Chia lịch Động & Tích hợp FSRS
- **FR-06.1 — Thuật toán Chia lịch Động Đa môn (Dynamic Daily Scheduler):**
  Mỗi môn học $i$ có các biến: $D_{\text{left}, i}$ (số ngày còn lại tới `exam_date`), $B_i$ (`buffer_days`), $U_i$ (số đơn vị còn tồn đọng gồm câu/thẻ mới và thẻ đến hạn ôn), $m_i$ (phút/đơn vị), $S_i \in [0.8, 1.5]$ (`severity_weight`), $M_i \in [0, 1]$ (`mastery_score`) và tổng quỹ thời gian học trong ngày `Budget` (phút, mặc định 240 phút, người dùng tự chỉnh được). Hệ thống tính toán lại lịch mỗi ngày (hoặc ngay khi hoàn thành bài/đổi tham số):
  $$D_{\text{eff}, i} = \max(1,\ D_{\text{left}, i} - B_i), \qquad E_i = U_i \cdot m_i \cdot (1 - 0.4 \cdot M_i), \qquad P_i = \frac{E_i}{D_{\text{eff}, i}}$$
  $$\Phi_i = P_i \cdot S_i \cdot \bigl(1 + 0.5 \cdot (1 - M_i)\bigr), \qquad A_i = \text{Budget} \cdot \frac{\Phi_i}{\sum_j \Phi_j}, \qquad \text{Overload Ratio} = \frac{\sum_j P_j}{\text{Budget}}$$
  - Làm tròn số phút $A_i$ bằng **phương pháp phân bổ phần dư lớn nhất (Largest Remainder Method)** để đảm bảo $\sum_i \text{round}(A_i) = \text{Budget}$ tuyệt đối, không lệch phút hiển thị.
  - **Chế độ Cứu nguy (Backlog Recovery):** Khi `Overload Ratio > 1.0`, Dashboard hiển thị cảnh báo kèm 3 nút hành động cụ thể: (1) Tăng `Budget` ngày hôm nay thêm đúng $\lceil \sum_j P_j - \text{Budget} \rceil$ phút; (2) Nén giảm `buffer_days` của môn có độ ưu tiên thấp hơn; (3) Kích hoạt chế độ cốt lõi (chỉ lấy 80% thẻ trọng yếu / mức độ cao nhất của môn có $S_i$ thấp để dồn phút cho môn sắp thi).
  - **Quy đổi khối Pomodoro 25 phút:** Tự động chuyển số phút $A_i$ thành danh sách hành động cụ thể theo phiên 25 phút + phần dư, ví dụ: *"Cơ sở dữ liệu (65 phút): 2 phiên Pomodoro (50 phút) + 1 phiên nhanh (15 phút) — Ôn 10 thẻ FSRS đến hạn -> Giải 2 bài SQL nhóm `06_relational_division`"*.
- **FR-06.2 — Lập lịch trí nhớ vi mô với `ts-fsrs`:**
  - Dùng thư viện `ts-fsrs` áp dụng chung cho Trắc nghiệm, Tự luận và SQL Lab.
  - **Tự động nâng ngưỡng ghi nhớ sát ngày thi:** Bình thường `target_retention = 0.90`; khi $D_{\text{left}, i} \le 14$ ngày, tự động nâng lên `0.95` (tối đa trần `0.97`, không vượt quá để tránh bùng nổ khối lượng ôn) và giới hạn `maximum_interval = min(180, max(1, D_left - 1))`.
  - **Tách bạch hàng đợi Học mới (`new`/`learning`) và Ôn tập (`review`/`relearning`):** Các mục mới đi qua bước học ngắn (1 phút -> 10 phút -> 1 ngày) trước khi chuyển sang pha `review` do FSRS tính chu kỳ.
  - **Tôn trọng khung giờ ngủ:** Mọi mốc `due` rơi vào khoảng `22:00` đến `07:59` (theo múi giờ `Asia/Ho_Chi_Minh`) sẽ tự động đẩy tiến sang `08:00` sáng kế tiếp.
  - **Nhật ký bất biến (`review_logs`):** Mọi lượt chấm/trả lời đều ghi thêm một bản ghi mới vào `review_logs`, không bao giờ ghi đè lịch sử cũ.

---

### FR-07: Xuất/Nhập Thẻ Anki (`.apkg`) & Sao lưu Ngoại tuyến (`.json`)
- **FR-07.1 — Xuất gói thẻ Anki `.apkg` trên trình duyệt:**
  - Dùng `anki-apkg-export` tạo tệp `.apkg` ngay phía client (hoặc qua dữ liệu JSON trả về từ API) theo bộ lọc: theo Môn học, theo Thẻ chủ đề / SQL Taxonomy, hoặc chỉ xuất các thẻ yếu (`lapses >= 1`).
  - Thẻ trắc nghiệm chuyển thành mặt trước (đề + phương án) và mặt sau (đáp án + giải thích); thẻ tự luận chuyển thành thẻ Cloze / Checklist ý chính; thẻ SQL chuyển thành mặt trước (đề + lược đồ bảng) và mặt sau (`reference_sql` + giải thích kỹ thuật). Công thức toán được giữ nguyên cú pháp tương thích Anki MathJax (`\(...\)`, `\[...\]`).
- **FR-07.2 — Sao lưu & Khôi phục toàn bộ dữ liệu (`.json`):**
  - Cho phép tải xuống 1 tệp nén/JSON chứa toàn bộ môn học, tài liệu markdown (không gồm vector thô quá nặng), câu hỏi, lịch sử thi thử và trạng thái `fsrs_cards` + `review_logs` để chống mất dữ liệu khi DB cloud nghỉ dài ngày.

---

### FR-08: Cổng MCP Server 1 chiều cho Google Antigravity
- Triển khai duy nhất route `app/api/mcp/route.ts` bằng thư viện `mcp-handler` theo chuẩn **Streamable HTTP** (không dùng HTTP+SSE cũ, không cần Redis).
- Bảo vệ bằng `Bearer Token` cấu hình qua biến môi trường `MCP_SERVER_TOKEN` (hoặc token cá nhân người dùng tạo trong Cài đặt).
- Công bố 4 công cụ chuẩn xác cho Google Antigravity truy vấn qua `.agents/mcp_config.json`:
  1. `search_study_chunks`: Tìm kiếm Hybrid Search trên kho đề cương của môn học.
  2. `get_weak_topics`: Trả về danh sách chủ đề / nhóm SQL Taxonomy có tỷ lệ sai hoặc số thẻ quá hạn cao nhất.
  3. `list_sql_problems`: Lọc danh sách bài tập SQL theo nhóm Taxonomy và trạng thái hoàn thành.
  4. `get_daily_study_plan`: Lấy kế hoạch học hôm nay (phút phân bổ, `Overload Ratio`, danh sách thẻ đến hạn).

---

## 2. Luồng người dùng chính (End-to-End User Flows)

### Luồng 1: Nạp tài liệu -> Hậu kiểm -> Ôn thi Trắc nghiệm / Interleaved CBT
1. Người dùng vào trang **Nhập liệu (`/ingest`)**, chọn môn học đích (ví dụ: *Mạng máy tính*).
2. Chọn nguồn tải lên (PDF đề thi hoặc file `.docx` đề cương) hoặc bấm **Chọn từ Google Drive** (Google Picker modal).
3. Hệ thống chạy tiền xử lý (`office-to-markdown` hoặc `pdfjs-dist`), hiển thị tiến trình từng lô 10–15 trang gọi Gemini Free API (có bộ đếm thời gian chờ cooldown giữa các lô).
4. Các câu có `confidence_score < 0.85` chuyển vào **Hàng đợi Hậu kiểm (`/verify`)**. Người dùng xem ảnh trang gốc bên trái, sửa nhanh lỗi dấu ngoặc LaTeX hoặc đáp án bên phải rồi bấm **Duyệt vào kho**.
5. Người dùng mở **Phòng thi (`/cbt`)**, chọn chế độ *Interleaved CBT* (trộn toàn bộ các chương của môn *Mạng máy tính*), làm bài trên giao diện toàn màn hình và bấm **Nộp bài**.
6. Hệ thống chấm điểm, lưu `exam_attempts` và cập nhật `fsrs_cards` + `review_logs`. Nếu có câu sai lặp lại từ 2 lần trở lên, lần ôn tiếp theo câu đó sẽ đi qua **Cổng Feynman** trước khi hiện lời giải.

### Luồng 2: Nhập đề SQL DBLab PTIT -> Làm bài SQL Lab -> Chấm DQL/DML/DDL
1. Người dùng vào **SQL Lab (`/sql-lab`)**, chọn **Import đề HTML** và tải lên tệp `.html` trích từ DBLab (hoặc chọn bài có sẵn trong Seed Data).
2. Backend parse file HTML, gọi Gemini Free sinh `setup_ddl_sql`, `seed_dml_sql`, `reference_sql`, gán nhãn Taxonomy (ví dụ `06_relational_division`) và chạy thử xác minh tự động trên Sandbox MySQL 8.0 trước khi lưu.
3. Người dùng mở bài tập: bên trái xem đề bài và cây cấu trúc bảng từ **Schema Explorer**, bên phải chọn mức luyện tập (*Mức 1: SQL Parsons* -> *Mức 2: Faded SQL* -> *Mức 3: Gõ SQL tự do* trên Monaco/CodeMirror 6).
4. Bấm **Chạy thử (`Run`)** để xem kết quả truy vấn ngay bên dưới, hoặc bấm **Nộp bài (`Submit Judge`)**.
5. Backend tạo schema `sbx_<uuid>`, chạy dữ liệu sạch, chấm theo chế độ `dql`/`dml`/`ddl` rồi xóa ngay schema `sbx_<uuid>`. Nếu `Wrong Answer`, hiển thị bảng **Result Diff** tô đỏ dòng/cột lệch; nếu `Accepted`, tự động đánh giá `Good`/`Easy` lên `fsrs_cards` và `review_logs`.

### Luồng 3: Luyện Tự luận RAG -> Chấm Checklist -> Tự đối chiếu & Cổng Feynman
1. Người dùng mở trang **Tự luận (`/essay`)**, chọn môn học và bấm **Sinh đề từ giáo trình** (hoặc chọn câu tự luận có sẵn).
2. Hệ thống tìm kiếm Hybrid Search trên `document_chunks`, sinh câu hỏi kèm Checklist 4 ý chính gắn `source_page`.
3. Người dùng gõ câu trả lời và bấm **Chấm bài**.
4. AI đánh giá từng ý (`full`/`partial`/`missing`) và trích nguyên văn câu trong bài làm. Nếu tổng điểm `< 70%`, khung **Đáp án chuẩn & Trích dẫn giáo trình** tự mở để người dùng đối chiếu và bấm mức đánh giá FSRS thật.
5. Nếu câu này đã từng sai nhiều lần (`lapses >= 2`), ở lượt làm sai tiếp theo **Cổng Feynman** sẽ khóa phần Đáp án chuẩn cho tới khi người dùng gõ lý giải nguyên nhân sai.

### Luồng 4: Theo dõi Đếm ngược & Xử lý Quá tải (Backlog Recovery)
1. Người dùng mở **Dashboard (`/dashboard`)** vào buổi sáng; hệ thống kiểm tra bảng `study_plans_daily` (nếu chưa có bản ghi ngày hôm nay hoặc mới thay đổi dữ liệu thì tính toán lại ngay).
2. Nếu hôm qua người dùng nghỉ không học khiến `Overload Ratio` nhảy lên `1.22`, thanh cảnh báo **Backlog Recovery** xuất hiện ở đầu trang cùng 3 lựa chọn xử lý 1-click.
3. Người dùng chọn phương án *"Tăng quỹ học hôm nay từ 240 lên 293 phút"*. Hệ thống cập nhật ngay các thẻ **Pomodoro 25 phút** theo từng môn và liệt kê đúng số thẻ FSRS đến hạn + bài SQL ưu tiên.

### Luồng 5: Kết nối Google Antigravity qua MCP & Xuất Anki `.apkg`
1. Người dùng cấu hình URL `http://localhost:3000/api/mcp` (hoặc URL Render) kèm Bearer Token vào `.agents/mcp_config.json` của Antigravity và gọi Antigravity hỏi: *"Lấy các nhóm SQL tôi hay sai nhất và soạn cho tôi 3 bài luyện thêm"*.
2. Trước khi đi xa không có mạng, người dùng vào trang **Xuất Anki (`/anki`)**, chọn môn học và bấm **Tải về `.apkg`** để chép vào ứng dụng Anki trên điện thoại.

---

## 3. Quy tắc nghiệp vụ & Xử lý ngoại lệ (Business Rules & Edge Cases)

| Trường hợp biên / Ngoại lệ | Quy tắc xử lý bắt buộc của hệ thống |
| :--- | :--- |
| **1. Gemini API Free trả lỗi `HTTP 429` (Vượt RPM/RPD)** | Hệ thống tự động thử lùi theo cấp số nhân (`exponential backoff`: 2s -> 5s -> 10s), tự động xoay sang khóa dự phòng (`GEMINI_API_KEY_SQL` / `GEMINI_API_KEY_BACKUP`) nếu còn khả dụng; nếu tất cả khóa đều chạm trần ngày, tạm dừng hàng đợi Ingestion ở trạng thái `paused_rate_limit` (lưu các trang đã xử lý thành công, không mất dữ liệu) và hướng dẫn người dùng dán thêm key Free khác hoặc chờ qua ngày mới. |
| **2. Người dùng nộp lệnh SQL nguy hiểm hoặc vòng lặp vô hạn** | Bộ tiền kiểm SQL (Pre-execution AST/Regex Guard) chặn ngay trước khi gửi xuống MySQL nếu phát hiện các từ khóa hệ thống (`DROP DATABASE`, `GRANT`, `REVOKE`, `CREATE USER`, `LOAD DATA`, `INTO OUTFILE`, `INFORMATION_SCHEMA` khi không phải bài DDL, `SLEEP`, `BENCHMARK`, `mysql.*`). Kết nối Sandbox chạy với tài khoản chỉ có quyền trên `sbx_%`, thời gian chạy câu lệnh tối đa 3 giây (`MAX_EXECUTION_TIME(3000)`), và khối `finally` luôn chạy `DROP DATABASE IF EXISTS sbx_<uuid>`. |
| **3. Chấm SQL DQL bị lệch tên cột viết hoa/thường hoặc thứ tự dòng** | Với các bài không yêu cầu thứ tự sắp xếp (`check_order = false`), SQL Judge sắp xếp chuẩn hóa toàn bộ tập dòng (theo tuần tự giá trị các cột) ở cả Result Set người dùng và đáp án chuẩn trước khi so sánh. Chuẩn hóa kiểu dữ liệu số (`10.00` == `10`) và định dạng `DATETIME` ISO trước khi so sánh từng ô. |
| **4. Render Free Cold Start (ngủ sau 15 phút không dùng)** | Màn hình chờ khi tải trang hoặc gọi API quá 3 giây hiển thị thông báo thân thiện *"Máy chủ miễn phí đang khởi động lại sau thời gian nghỉ (thường mất 30–50 giây)..."* kèm tự động retry 1 lần đối với các thao tác đọc (`GET`) và không làm mất dữ liệu đang nhập trong trình soạn thảo (nhờ lưu nháp tự động vào `localStorage`). |
| **5. Tệp PDF quá lớn (> 20 trang) hoặc file Word chứa công thức MathType OLE** | PDF > 20 trang bị chia tự động thành các lô 12 trang; nếu là PDF text (`pdfjs-dist` đọc được), không gửi file PDF nguyên gốc mà chỉ gửi text từng lô để tránh lỗi giới hạn token đầu ra. Với file `.docx`, `@aidalinfo/office-to-markdown` trích OMML sang LaTeX trực tiếp; các ảnh công thức OLE dạng WMF/PNG được tách riêng và dịch sang LaTeX bằng Gemini Vision. |
| **6. Hai người dùng (chủ web và bạn học) dùng chung hệ thống** | Mọi truy vấn dữ liệu (`subjects`, `documents`, `study_items`, `fsrs_cards`, `exam_attempts`) đều bắt buộc lọc theo `user_id` của phiên Better Auth. Mỗi người có kho riêng và ưu tiên dùng Gemini Key BYOK của chính người đó trước khi rơi về key mặc định (nếu chủ web cho phép dùng chung). |
| **7. Không có dữ liệu mới trên DB Cloud miễn phí lâu ngày** | GitHub Actions chạy workflow định kỳ mỗi tuần 1 lần gọi `GET /api/health` (thực hiện `SELECT 1` lên TiDB Cloud) để giữ trạng thái hoạt động, đồng thời nhắc người dùng sao lưu định kỳ bằng nút Export `.json` + `.apkg`. |

---

## 4. Yêu cầu phi chức năng (Non-Functional Requirements)

- **Hiệu năng & Tài nguyên (Render Free 512 MB RAM / 0.5 CPU):**
  - Toàn bộ tác vụ nặng (parse PDF, embedding, chấm SQL) phải xử lý theo luồng/lô nhỏ để mức tiêu thụ RAM của tiến trình Node.js luôn giữ dưới `350 MB` nhằm tránh lỗi `Out Of Memory (OOM)` trên Render Free.
  - Phản hồi truy vấn đọc danh sách bài tập / Dashboard phải dưới `500 ms` (khi server đã thức). Thời gian chấm một lượt SQL Sandbox (tạo schema -> seed -> chạy -> diff -> xóa schema) tối đa dưới `3.000 ms`.
- **Bảo mật:**
  - Tuyệt đối không lộ `GEMINI_API_KEY`, `BETTER_AUTH_SECRET`, `DATABASE_URL` hay `SANDBOX_DATABASE_URL` ra bundle phía Client.
  - Khóa BYOK của người dùng lưu DB phải được mã hóa đối xứng bằng `ENCRYPTION_SECRET` (32 bytes).
  - Cổng `/api/mcp` bắt buộc kiểm tra `Authorization: Bearer <token>` hợp lệ trước khi thực thi bất kỳ công cụ nào.
- **Tương thích trình duyệt & Thiết bị:**
  - Hiển thị chuẩn xác trên Desktop (`>= 1280px`) và Mobile (`390px`), không vỡ khung ngang với công thức KaTeX dài hoặc bảng kết quả SQL nhiều cột (sử dụng container cuộn ngang `overflow-x-auto`).
  - SQL Editor chuyển động mượt giữa **Monaco Editor** (`>= 768px`) và **CodeMirror 6** (`< 768px`).
