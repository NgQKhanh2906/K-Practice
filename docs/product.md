# Tài Liệu Sản Phẩm (Product Specification) — K-Practice

## 1. Tầm nhìn sản phẩm (Product Vision)

**K-Practice** hướng tới việc trở thành một không gian làm việc ôn thi hợp nhất (All-in-One Exam Prep & SQL Lab Studio) cho sinh viên ngành Công nghệ Thông tin, giải quyết triệt để sự phân mảnh giữa việc đọc giáo trình PDF, làm đề trắc nghiệm, luyện viết câu trả lời tự luận, thực hành truy vấn SQL và lập kế hoạch ôn tập trước kỳ thi.

Thay vì để người học tự xoay xở với 4–5 công cụ rời rạc không liên thông dữ liệu, K-Practice xây dựng một **Lớp chuẩn hóa tri thức thống nhất** làm trung tâm: mọi tài liệu đầu vào chỉ cần nạp một lần để phục vụ đồng thời cho cả ba không gian luyện tập (Trắc nghiệm, Tự luận RAG, SQL Lab), và mọi kết quả luyện tập đều cập nhật trực tiếp vào một **Bộ lập lịch FSRS duy nhất**. Toàn bộ hệ thống cam kết vận hành **0 đồng** hạ tầng và API dựa trên MySQL 8.0, Gemini API Free Tier và Render Free.

---

## 2. Chân dung người dùng (User Personas)

### 2.1. Persona chính: Sinh viên CNTT tự ôn thi cuối kỳ (Solo Student)
- **Thông tin:** Sinh viên năm 2–4 khối ngành CNTT (điển hình là sinh viên PTIT đang học các môn lý thuyết chuyên ngành kết hợp Cơ sở dữ liệu).
- **Thiết bị & Môi trường:** Dùng Laptop Windows làm việc chính (đã cài sẵn MySQL Workbench 8.0 để học môn CSDL) và thỉnh thoảng dùng điện thoại đọc lại đề cương hoặc xem lịch học. Đã có công cụ trường (`code.ptit.edu.vn`) để làm bài tập C/C++/Java/Python nên không cần web tự chế lại trình biên dịch các ngôn ngữ đó, nhưng cần môi trường chuyên sâu để luyện SQL chuẩn DBLab (`db.ptit.edu.vn`) và ôn lý thuyết/trắc nghiệm các môn khác.
- **Nhu cầu cốt lõi:**
  - Nạp nhanh slide, đề cương `.docx`, ảnh chụp đề thi cũ hoặc file `.html` bài tập SQL để học ngay không tốn công gõ lại.
  - Có trình chấm SQL tự động chỉ ra chính xác sai lệch dữ liệu ở dòng/cột nào và phân loại theo dạng kỹ thuật hay yếu.
  - Biết rõ mỗi ngày cần dành bao nhiêu phút cho từng môn để kịp trước ngày thi mà không bị quá tải.
- **Rào cản:** Không có thẻ tín dụng quốc tế để đăng ký dịch vụ cloud trả phí; ngại tự cấu hình hạ tầng phức tạp.

### 2.2. Persona phụ: Nhóm bạn cùng lớp ôn thi chung (3–5 sinh viên)
- **Thông tin:** Nhóm học chung muốn dùng lại ngân hàng đề trắc nghiệm hoặc bộ bài SQL đã số hóa.
- **Nhu cầu cốt lõi:** Truy cập qua URL công khai trên Render, tự dán `GEMINI_API_KEY` miễn phí cá nhân vào phần Cài đặt (BYOK) để sử dụng các tính năng AI mà không làm cạn hạn mức gọi API của người tạo web.

---

## 3. Bài toán giải quyết (Pain Points)

| STT | Nỗi đau khi ôn thi truyền thống | Cách K-Practice giải quyết triệt để |
| :--- | :--- | :--- |
| **1** | **Phân mảnh dữ liệu và lặp thao tác nhập liệu:** Giáo trình để trên Google Drive, đề trắc nghiệm nằm trong file Word lỗi công thức toán, lịch ôn thi ghi tay trên giấy. | Nạp tài liệu 1 lần vào Lớp chuẩn hóa tri thức: tự chuyển công thức OMML/MathType sang LaTeX, tách câu hỏi vào kho chung và tách đoạn văn vào kho RAG MySQL. |
| **2** | **Luyện SQL thiếu phản hồi chi tiết và thiếu lộ trình theo dạng bài:** Tự chạy query trên MySQL Workbench không biết kết quả mình viết đã khớp hoàn toàn với đáp án chuẩn (kể cả DML/DDL) hay chưa, không biết mình hay sai dạng Phép chia quan hệ hay `GROUP BY + HAVING`. | Phòng Lab SQL chấm tự động chuẩn DBLab PTIT (hỗ trợ cả DQL, DML và DDL), hiển thị bảng Diff đối chiếu từng dòng/cột, phân loại theo 10 nhóm Taxonomy của `db-pshit` và hỗ trợ 3 nấc SQL Parsons -> Faded SQL -> Gõ tự do. |
| **3** | **Ảo giác năng lực khi dùng AI chấm tự luận:** Các chatbot thông thường thường chấm điểm rất lỏng tay hoặc bịa thêm kiến thức ngoài giáo trình khi chấm bài tự luận. | Chấm theo Evidence-Grounded Analytic Checklist (3–6 ý chính neo chặt `chunk_id` và số trang tài liệu), bắt buộc AI trích dẫn nguyên văn câu làm bài và buộc người học tự đối chiếu khi điểm dưới 70%. |
| **4** | **Học dồn trước kỳ thi và sụp đổ kế hoạch khi lỡ nghỉ 1–2 ngày:** Lập thời khóa biểu tĩnh trên Excel dễ vỡ kế hoạch khi bận đồ án hoặc sát giờ thi mới nhận ra chưa ôn kịp môn nặng. | Thuật toán chia lịch động tính toán lại quỹ phút mỗi ngày dựa trên `Overload Ratio`, tự động đề xuất 3 phương án cứu lịch (Backlog Recovery) và tự tăng ngưỡng ghi nhớ `ts-fsrs` từ 90% lên 95% trong 14 ngày cuối. |
| **5** | **Học vẹt theo thứ tự chương và lặp lại lỗi cũ:** Làm hết trắc nghiệm Chương 1 mới sang Chương 2 khiến não đoán đáp án theo quán tính; các câu khó cứ sai đi sai lại nhưng vẫn lướt qua đáp án ngay. | Tích hợp chế độ **Interleaved CBT Mode** (trộn đa chương toàn màn hình) và **Cổng Tự giải thích Feynman** (bắt buộc giải thích nguyên nhân sai trước khi mở lời giải đối với thẻ leech). |

---

## 4. Giá trị cốt lõi khác biệt (Unique Selling Propositions — USP)

1. **Một lần nạp tài liệu — Phục vụ đa chế độ luyện tập:** Một file bài giảng hoặc đề cương `.docx`/`.pdf` vừa sinh bộ câu hỏi trắc nghiệm LaTeX, vừa xây dựng kho vector RAG tiếng Việt cho tự luận, vừa đồng bộ trực tiếp vào lịch ôn tập FSRS.
2. **SQL Judge chuyên sâu chuẩn MySQL 8.0 DBLab PTIT:** Không dừng ở `SELECT` đơn thuần như các sandbox trình duyệt thông thường, hệ thống chấm được cả `INSERT`/`UPDATE`/`DELETE` (so sánh snapshot trạng thái bảng) và `CREATE`/`ALTER TABLE` (kiểm tra `INFORMATION_SCHEMA` + test ràng buộc khóa ngoại/khóa chính), kết hợp 10 nhóm Taxonomy và sư phạm SQL Parsons.
3. **Kiến trúc 0 đồng thuần túy, tương thích Local Workbench & Cloud:** Chạy mượt ngay trên MySQL Workbench 8.0 ở máy cá nhân và triển khai miễn phí hoàn toàn trên TiDB Cloud Starter + Render Free + GitHub Actions mà không đòi hỏi thẻ tín dụng.
4. **Kết nối trực tiếp với Google Antigravity qua MCP Server:** Mở cổng `/api/mcp` để chính trợ lý Antigravity trong quá trình học có thể truy vấn kho đề cương và danh sách các chủ đề yếu của người học.

---

## 5. Phạm vi MVP (Scope Definition)

### 5.1. Trong phạm vi MVP (In-Scope)
- **Quản lý môn học & Xác thực:** Đăng nhập Better Auth (Email/Password + Google OAuth quyền `drive.file`), quản lý môn học (ngày thi, ngày đệm, trọng số), cài đặt nhiều Gemini API Key Free (BYOK).
- **Số hóa tài liệu & Trắc nghiệm:** Nhập Ảnh, PDF, `.docx` (giữ công thức OMML), chọn file Google Drive qua Google Picker; màn hình Hậu kiểm cạnh ảnh gốc; hiển thị KaTeX; bộ tạo đề 3 chế độ (Theo chương / Thi thử chuẩn / Đánh điểm yếu) + **Interleaved CBT Mode**.
- **Tự luận RAG & MCP:** Tách chunk + embedding Gemini Free lưu MySQL 8.0 (`FULLTEXT INDEX` + Vector JSON); tách ngân hàng tự luận và sinh câu hỏi kèm Checklist dẫn chứng trang; chấm tự luận 3 mức + đối chiếu dưới 70%; **Feynman Self-Explanation Gate** cho thẻ sai lặp lại; cổng **MCP Server 1 chiều** (`/api/mcp`).
- **Phòng Lab SQL (MySQL 8.0):** Nhập đề `.html` chuẩn `db-pshit` / ảnh / nhập tay; phân loại 10 nhóm Taxonomy; chấm tự động DQL/DML/DDL trên schema sandbox cô lập `sbx_<uuid>`; Monaco Editor (desktop) / CodeMirror 6 (mobile); Schema Explorer Sidebar; bảng đối chiếu Result Diff; 3 chế độ luyện (SQL Parsons / Faded SQL / Gõ tự do); Gia sư Socratic 3 nấc.
- **Lập lịch động & Anki:** Bộ đếm ngược ngày thi, thuật toán chia lịch động đa môn + Backlog Recovery + Pomodoro 25 phút; tích hợp `ts-fsrs` (0.90 -> 0.95 trong 14 ngày cuối); xuất/nhập thẻ Anki `.apkg` và sao lưu/khôi phục `.json`.

### 5.2. Ngoài phạm vi dự án (Out-of-Scope — Đã chủ động loại bỏ)
- Không xây dựng trình biên dịch/sandbox cho Python, Java, C, C++ (đã có nền tảng `code.ptit.edu.vn` của trường).
- Không xây dựng tính năng Sổ tay lỗi sai gắn nhãn sau từng câu (Error Clinic).
- Không xây dựng tính năng Đo độ tự tin trước khi xem đáp án (Confidence Calibration).
- Không xây dựng chế độ Micro-Session 5–15 phút và đóng gói cài đặt PWA offline mobile.
- Không xây dựng MCP Client để kết nối đọc dữ liệu từ Remote Notion MCP hay Obsidian.
- Không xây dựng cổng thanh toán, gói cước trả phí hay quản trị đa tổ chức (multi-tenant enterprise).

---

## 6. Tiêu chí đo lường thành công (Success Metrics)

1. **Độ chính xác số hóa công thức và đề bài:** Chuyển đổi thành công tài liệu `.docx` có công thức OMML và PDF đề thi mẫu sang JSON hiển thị đúng trên KaTeX với tỷ lệ hậu kiểm thủ công dưới 15% tổng số câu.
2. **Độ chính xác SQL Judge:** Vượt qua 100% bộ test mẫu gồm tối thiểu 3 bài DQL, 2 bài DML và 2 bài DDL trên cả MySQL 8.0 Local (Workbench 8.0) và TiDB Cloud Starter Free trong thời gian phản hồi dưới 3 giây/lượt chấm.
3. **Độ tin cậy lập lịch FSRS & Chia lịch động:** Tổng thời lượng phân bổ mỗi ngày khớp chính xác 100% quỹ `Budget` (không sai lệch phút làm tròn); tự động kích hoạt Backlog Recovery khi `Overload Ratio > 1` và rút chu kỳ ôn đúng công thức FSRS khi bước vào 14 ngày cuối (`R_target = 0.95`).
4. **Chi phí vận hành thực tế:** Tổng hóa đơn hàng tháng của toàn bộ hệ thống (Database, Hosting, Storage, CI/CD, Gemini API) duy trì ở mức **0 USD**, không phát sinh yêu cầu gắn thẻ thanh toán.
