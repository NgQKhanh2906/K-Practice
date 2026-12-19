import "dotenv/config";
import dotenv from "dotenv";
import crypto from "node:crypto";
import type { RowDataPacket } from "mysql2";
import type { AppDatabase } from "./index";
import type mysql from "mysql2/promise";
import {
  documentChunks,
  documents,
  fsrsCards,
  studyItems,
  subjects,
  users,
  type EssayContent,
  type McqContent,
  type SqlContent,
} from "./schema";

dotenv.config({ path: ".env.local" });

function addDaysIsoDate(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

async function ensureFulltextIndex(appPool: mysql.Pool) {
  const [rows] = await appPool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'document_chunks'
       AND INDEX_NAME = 'idx_chunks_content_ft'`
  );
  const count = Number(rows[0]?.cnt ?? 0);
  if (count === 0) {
    try {
      await appPool.query(
        "ALTER TABLE document_chunks ADD FULLTEXT INDEX idx_chunks_content_ft (content)"
      );
    } catch (error) {
      const dbError = error as { errno?: number; message?: string };
      const isTiDbColumnarError =
        dbError?.errno === 8200 ||
        Boolean(dbError?.message?.includes("ADD_COLUMNAR_REPLICA_ON_DEMAND"));

      if (!isTiDbColumnarError) {
        throw error;
      }

      try {
        await appPool.query(
          "ALTER TABLE document_chunks ADD FULLTEXT INDEX idx_chunks_content_ft (content) ADD_COLUMNAR_REPLICA_ON_DEMAND"
        );
      } catch (tidbError) {
        console.warn(
          "[SEED_WARN] Bo qua FULLTEXT INDEX tren TiDB Cloud (hybrid-search da co fallback):",
          tidbError instanceof Error ? tidbError.message : String(tidbError)
        );
      }
    }
  }
}

async function seed(appDb: AppDatabase, appPool: mysql.Pool) {
  await ensureFulltextIndex(appPool);
  const userId = "user_demo_kpractice";
  const now = new Date();

  await appDb
    .insert(users)
    .values({
      id: userId,
      name: "Sinh vien Demo K-Practice",
      email: "demo@kpractice.local",
      emailVerified: true,
      dailyBudgetMins: 240,
    })
    .onDuplicateKeyUpdate({
      set: {
        name: "Sinh vien Demo K-Practice",
        dailyBudgetMins: 240,
      },
    });

  const subjectSeeds = [
    {
      id: "subj_csdl",
      userId,
      name: "Cơ sở dữ liệu (PTIT)",
      code: "INT1313",
      examDate: addDaysIsoDate(10),
      bufferDays: 2,
      severityWeight: "1.40",
      dailyUnitMinutes: 5,
      targetRetention: "0.95",
      masteryScore: "0.350",
      color: "#2563EB",
    },
    {
      id: "subj_mmt",
      userId,
      name: "Mạng máy tính",
      code: "INT1332",
      examDate: addDaysIsoDate(21),
      bufferDays: 2,
      severityWeight: "1.20",
      dailyUnitMinutes: 3,
      targetRetention: "0.90",
      masteryScore: "0.500",
      color: "#0D9488",
    },
    {
      id: "subj_trr2",
      userId,
      name: "Toán rời rạc 2",
      code: "INT1359",
      examDate: addDaysIsoDate(35),
      bufferDays: 3,
      severityWeight: "1.10",
      dailyUnitMinutes: 4,
      targetRetention: "0.90",
      masteryScore: "0.600",
      color: "#7C3AED",
    },
  ];

  for (const subj of subjectSeeds) {
    await appDb
      .insert(subjects)
      .values(subj)
      .onDuplicateKeyUpdate({
        set: {
          name: subj.name,
          code: subj.code,
          examDate: subj.examDate,
          bufferDays: subj.bufferDays,
          severityWeight: subj.severityWeight,
          dailyUnitMinutes: subj.dailyUnitMinutes,
          targetRetention: subj.targetRetention,
          masteryScore: subj.masteryScore,
          color: subj.color,
        },
      });
  }

  const csdlChunkContent =
    "Trong hệ quản trị CSDL, một giao dịch (Transaction) phải đảm bảo 4 tính chất ACID. Atomicity (Tính nguyên tố) đảm bảo mọi thao tác trong giao dịch hoặc thành công toàn bộ hoặc hủy bỏ (Rollback) toàn bộ. Consistency (Tính nhất quán) đảm bảo giao dịch đưa CSDL từ trạng thái hợp lệ này sang trạng thái hợp lệ khác tuân thủ mọi ràng buộc toàn vẹn. Isolation (Tính cô lập) đảm bảo các giao dịch thực thi đồng thời không làm sai lệch trạng thái trung gian của nhau. Durability (Tính bền vững) đảm bảo kết quả sau khi Commit được lưu vĩnh viễn ngay cả khi mất điện.";

  const mmtChunkContent =
    "Giao thức TCP thiết lập kết nối tin cậy bằng quy trình bắt tay 3 bước (3-way handshake). Bước 1, Client gửi gói tin cờ SYN=1 kèm số thứ tự khởi tạo seq=x. Bước 2, Server phản hồi gói SYN=1, ACK=1 với ack=x+1 và số thứ tự riêng seq=y. Bước 3, Client gửi lại gói ACK=1 với ack=y+1, sau đó hai bên chuyển sang trạng thái ESTABLISHED để truyền dữ liệu.";

  const documentSeeds = [
    {
      id: "doc_csdl_seed",
      userId,
      subjectId: "subj_csdl",
      title: "Giáo trình Cơ sở dữ liệu PTIT",
      sourceType: "pdf" as const,
      contentHash: sha256("seed_doc_csdl_ptit_v1"),
      parseStatus: "completed" as const,
      totalPages: 60,
      processedPages: 60,
      rawMarkdown: `# Chương 4: Giao dịch & ACID\n\n${csdlChunkContent}`,
    },
    {
      id: "doc_mmt_seed",
      userId,
      subjectId: "subj_mmt",
      title: "Bài giảng Mạng máy tính - Tầng giao vận",
      sourceType: "pdf" as const,
      contentHash: sha256("seed_doc_mmt_tcp_v1"),
      parseStatus: "completed" as const,
      totalPages: 32,
      processedPages: 32,
      rawMarkdown: `# Chương 3: Giao thức TCP\n\n${mmtChunkContent}`,
    },
  ];

  for (const doc of documentSeeds) {
    await appDb
      .insert(documents)
      .values(doc)
      .onDuplicateKeyUpdate({
        set: {
          title: doc.title,
          parseStatus: doc.parseStatus,
          totalPages: doc.totalPages,
          processedPages: doc.processedPages,
          rawMarkdown: doc.rawMarkdown,
        },
      });
  }

  const chunkSeeds = [
    {
      id: "chunk_csdl_01",
      documentId: "doc_csdl_seed",
      subjectId: "subj_csdl",
      userId,
      chunkIndex: 0,
      pageNumber: 42,
      headingPath: "Chương 4 > Giao dịch & ACID",
      content: csdlChunkContent,
      embedding: null,
      tokenCount: 140,
    },
    {
      id: "chunk_mmt_01",
      documentId: "doc_mmt_seed",
      subjectId: "subj_mmt",
      userId,
      chunkIndex: 0,
      pageNumber: 18,
      headingPath: "Chương 3 > Bắt tay 3 bước TCP",
      content: mmtChunkContent,
      embedding: null,
      tokenCount: 95,
    },
  ];

  for (const chunk of chunkSeeds) {
    await appDb
      .insert(documentChunks)
      .values(chunk)
      .onDuplicateKeyUpdate({
        set: {
          pageNumber: chunk.pageNumber,
          headingPath: chunk.headingPath,
          content: chunk.content,
          tokenCount: chunk.tokenCount,
        },
      });
  }

  const mcq1Content: McqContent = {
    question_markdown:
      "Cho đồ thị vô hướng liên thông $G = (V, E)$ có $|V| = 7$ đỉnh. Điều kiện cần và đủ để $G$ có chu trình Euler là gì?",
    options: [
      "Mọi đỉnh của $G$ đều có bậc chẵn",
      "Có đúng 2 đỉnh bậc lẻ và các đỉnh còn lại bậc chẵn",
      "Tổng bậc của mọi đỉnh bằng $2|E|$",
      "Đồ thị $G$ có bậc mỗi đỉnh $\\deg(v) \\ge \\frac{|V|}{2}$",
    ],
    correct_answer: 0,
    explanation:
      "Theo định lý Euler cho đồ thị vô hướng liên thông: $G$ có chu trình Euler khi và chỉ khi mọi đỉnh đều có bậc chẵn. Nếu có đúng 2 đỉnh bậc lẻ thì chỉ có đường đi Euler.",
    source_page: 14,
  };

  const mcq2Content: McqContent = {
    question_markdown:
      "Một mạng lớp C có địa chỉ `192.168.10.0/24` được chia thành các mạng con với mặt nạ `/27`. Số lượng mạng con tối đa và số địa chỉ IP khả dụng (usable hosts) trên mỗi mạng con lần lượt là:",
    options: [
      "$2^3 = 8$ mạng con, mỗi mạng $2^5 - 2 = 30$ host",
      "$2^4 = 16$ mạng con, mỗi mạng $2^4 - 2 = 14$ host",
      "$2^3 = 8$ mạng con, mỗi mạng $2^5 = 32$ host",
      "$2^5 = 32$ mạng con, mỗi mạng $2^3 - 2 = 6$ host",
    ],
    correct_answer: 0,
    explanation:
      "Từ mạng `/24` chia thành mạng con `/27`, ta mượn thêm $27 - 24 = 3$ bit cho phần subnet nên tạo được tối đa $2^3 = 8$ mạng con. Số bit còn lại cho phần host là $32 - 27 = 5$ bit, nhưng luôn phải trừ 2 địa chỉ đặc biệt (Network ID và Broadcast) nên mỗi mạng con có $2^5 - 2 = 30$ host khả dụng. Phương án 32 host sai vì quên trừ 2 địa chỉ đặc biệt, còn 16 mạng con ứng với mặt nạ `/28`.",
    source_page: 18,
  };

  const mcq3Content: McqContent = {
    question_markdown:
      "Cho lược đồ quan hệ $R(A, B, C, D)$ với tập phụ thuộc hàm $F = \\{A \\rightarrow B,\\ B \\rightarrow C,\\ C \\rightarrow D\\}$. Khóa ứng viên duy nhất của $R$ là gì và $R$ đang đạt dạng chuẩn cao nhất nào?",
    options: [
      "Khóa $A$, đạt chuẩn 2NF nhưng chưa đạt 3NF",
      "Khóa $A$, đạt chuẩn 3NF",
      "Khóa $AB$, đạt chuẩn 1NF",
      "Khóa $A$, đạt chuẩn BCNF",
    ],
    correct_answer: 0,
    explanation:
      "Bao đóng $A^+ = \\{A, B, C, D\\}$ nên $A$ là khóa duy nhất (không có phụ thuộc bộ phận nên đạt 2NF). Tuy nhiên có phụ thuộc bắc cầu $A \\rightarrow B \\rightarrow C$ (với $B, C$ không phải thuộc tính khóa) nên vi phạm 3NF.",
    source_page: 28,
  };

  const essay1Content: EssayContent = {
    prompt_markdown:
      "Phân tích vai trò của 4 tính chất ACID trong giao dịch cơ sở dữ liệu và lấy ví dụ minh họa trên bài toán chuyển khoản ngân hàng.",
    model_answer_markdown:
      "Giao dịch đảm bảo 4 tính chất ACID gồm Atomicity (nguyên tố - làm trọn vẹn hoặc rollback toàn bộ), Consistency (nhất quán - giữ đúng ràng buộc toàn vẹn trước và sau giao dịch), Isolation (cô lập - tránh đọc bẩn và mất cập nhật khi chạy đồng thời) và Durability (bền vững - lưu lâu dài sau khi Commit).",
    rubric_checklist: [
      {
        id: "chk_csdl_1",
        key_concept:
          "Atomicity (Nguyên tố): thực hiện trọn vẹn hoặc Rollback toàn bộ nếu lỗi giữa chừng (ví dụ trừ tiền A nhưng chưa cộng B thì phải hoàn lại cho A).",
        point_weight: 0.25,
        source_chunk_id: "chunk_csdl_01",
        source_page: 42,
      },
      {
        id: "chk_csdl_2",
        key_concept:
          "Consistency (Nhất quán): tổng tiền hoặc ràng buộc toàn vẹn (số dư >= 0, khóa ngoại) phải đúng trước và sau giao dịch.",
        point_weight: 0.25,
        source_chunk_id: "chunk_csdl_01",
        source_page: 42,
      },
      {
        id: "chk_csdl_3",
        key_concept:
          "Isolation (Cô lập): hai giao dịch chuyển khoản đồng thời vào cùng một tài khoản không gây ghi đè sai số dư (tránh Dirty Read / Lost Update).",
        point_weight: 0.25,
        source_chunk_id: "chunk_csdl_01",
        source_page: 42,
      },
      {
        id: "chk_csdl_4",
        key_concept:
          "Durability (Bền vững): sau khi hệ thống báo Commit thành công, dữ liệu phải được ghi bền vào đĩa (redo log) kể cả khi sập nguồn.",
        point_weight: 0.25,
        source_chunk_id: "chunk_csdl_01",
        source_page: 42,
      },
    ],
  };

  const essay2Content: EssayContent = {
    prompt_markdown:
      "Trình bày chi tiết quy trình bắt tay 3 bước (3-way handshake) của TCP kèm các cờ điều khiển và số thứ tự (seq, ack).",
    model_answer_markdown:
      "Quy trình bắt tay 3 bước gồm: Bước 1 Client gửi SYN=1, seq=x; Bước 2 Server phản hồi SYN=1, ACK=1, ack=x+1, seq=y; Bước 3 Client xác nhận ACK=1, ack=y+1 và cả hai bên chuyển sang trạng thái ESTABLISHED.",
    rubric_checklist: [
      {
        id: "chk_mmt_1",
        key_concept:
          "Bước 1 (Client -> Server): gửi phân đoạn với cờ SYN=1 và chọn số thứ tự ban đầu seq=x.",
        point_weight: 0.25,
        source_chunk_id: "chunk_mmt_01",
        source_page: 18,
      },
      {
        id: "chk_mmt_2",
        key_concept:
          "Bước 2 (Server -> Client): phản hồi phân đoạn có cờ SYN=1, ACK=1, giá trị ack=x+1 và số thứ tự của Server seq=y.",
        point_weight: 0.25,
        source_chunk_id: "chunk_mmt_01",
        source_page: 18,
      },
      {
        id: "chk_mmt_3",
        key_concept:
          "Bước 3 (Client -> Server): xác nhận bằng cờ ACK=1 và ack=y+1 (seq=x+1).",
        point_weight: 0.25,
        source_chunk_id: "chunk_mmt_01",
        source_page: 18,
      },
      {
        id: "chk_mmt_4",
        key_concept:
          "Kết quả: cả hai đầu chuyển sang trạng thái ESTABLISHED để bắt đầu truyền dữ liệu song công tin cậy.",
        point_weight: 0.25,
        source_chunk_id: "chunk_mmt_01",
        source_page: 18,
      },
    ],
  };

  const sql1Content: SqlContent = {
    title: "SQL-DEMO-003: Tính tổng doanh thu theo từng khách hàng",
    prompt_markdown:
      "Cho hai bảng `customers` và `orders`. Viết câu lệnh SQL liệt kê `customer_id`, `full_name` và `total_revenue` (tổng `total_amount` của các đơn hàng có trạng thái `'COMPLETED'`) của từng khách hàng. Những khách hàng chưa có đơn hoàn tất nào vẫn phải hiển thị với `total_revenue = 0`. Sắp xếp kết quả theo `total_revenue` giảm dần, nếu bằng nhau thì theo `customer_id` tăng dần.",
    grading_mode: "dql",
    check_order: true,
    strict_column_names: true,
    target_tables: ["customers", "orders"],
    setup_ddl_sql: `CREATE TABLE customers (
  customer_id INT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL
);
CREATE TABLE orders (
  order_id INT PRIMARY KEY,
  customer_id INT NOT NULL,
  total_amount DECIMAL(12, 2) NOT NULL,
  status VARCHAR(20) NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
);`,
    seed_dml_sql: `INSERT INTO customers (customer_id, full_name) VALUES
  (1, 'Nguyen Van An'),
  (2, 'Tran Thi Binh'),
  (3, 'Le Hoang Cuong');
INSERT INTO orders (order_id, customer_id, total_amount, status) VALUES
  (101, 1, 500000.00, 'COMPLETED'),
  (102, 1, 250000.00, 'COMPLETED'),
  (103, 2, 900000.00, 'CANCELLED'),
  (104, 2, 300000.00, 'COMPLETED');`,
    ddl_assertions: null,
    reference_sql: `SELECT
  c.customer_id,
  c.full_name,
  COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.total_amount ELSE 0 END), 0) AS total_revenue
FROM customers c
LEFT JOIN orders o ON c.customer_id = o.customer_id
GROUP BY c.customer_id, c.full_name
ORDER BY total_revenue DESC, c.customer_id ASC;`,
    faded_template:
      "SELECT c.customer_id, c.full_name, ___ AS total_revenue FROM customers c ___ JOIN orders o ON ___ GROUP BY c.customer_id, c.full_name ORDER BY ___;",
    parsons_blocks: [
      {
        id: "b1",
        code: "SELECT c.customer_id, c.full_name, COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.total_amount ELSE 0 END), 0) AS total_revenue",
        order_index: 1,
        is_distractor: false,
      },
      {
        id: "b2",
        code: "FROM customers c",
        order_index: 2,
        is_distractor: false,
      },
      {
        id: "b3",
        code: "LEFT JOIN orders o ON c.customer_id = o.customer_id",
        order_index: 3,
        is_distractor: false,
      },
      {
        id: "b4",
        code: "INNER JOIN orders o ON c.customer_id = o.customer_id",
        order_index: null,
        is_distractor: true,
      },
      {
        id: "b5",
        code: "GROUP BY c.customer_id, c.full_name",
        order_index: 4,
        is_distractor: false,
      },
      {
        id: "b6",
        code: "ORDER BY total_revenue DESC, c.customer_id ASC;",
        order_index: 5,
        is_distractor: false,
      },
    ],
    explanation:
      "Cần dùng LEFT JOIN kết hợp COALESCE và CASE WHEN để khách hàng chưa có đơn hoàn tất vẫn hiển thị total_revenue = 0.",
    sandbox_verified: true,
  };

  const sql2Content: SqlContent = {
    title: "SQL-DEMO-008: Tăng lương 10% cho nhân viên phòng IT có thâm niên",
    prompt_markdown:
      "Cho bảng `employees`. Viết câu lệnh `UPDATE` tăng lương (`salary`) thêm `10%` cho các nhân viên thuộc phòng `'IT'` có năm vào làm (`hire_year`) trước năm `2023`.",
    grading_mode: "dml",
    check_order: false,
    strict_column_names: true,
    target_tables: ["employees"],
    setup_ddl_sql: `CREATE TABLE employees (
  emp_id INT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  department VARCHAR(50) NOT NULL,
  hire_year INT NOT NULL,
  salary DECIMAL(12, 2) NOT NULL
);`,
    seed_dml_sql: `INSERT INTO employees (emp_id, full_name, department, hire_year, salary) VALUES
  (1, 'Pham Minh Duc', 'IT', 2021, 20000000.00),
  (2, 'Hoang Lan Anh', 'IT', 2024, 15000000.00),
  (3, 'Vu Tien Dung', 'HR', 2020, 18000000.00);`,
    ddl_assertions: null,
    reference_sql: `UPDATE employees
SET salary = salary * 1.10
WHERE department = 'IT' AND hire_year < 2023;`,
    faded_template:
      "UPDATE employees SET salary = ___ WHERE department = ___ AND hire_year < ___;",
    parsons_blocks: [
      {
        id: "b1",
        code: "UPDATE employees",
        order_index: 1,
        is_distractor: false,
      },
      {
        id: "b2",
        code: "SET salary = salary * 1.10",
        order_index: 2,
        is_distractor: false,
      },
      {
        id: "b3",
        code: "WHERE department = 'IT' AND hire_year < 2023;",
        order_index: 3,
        is_distractor: false,
      },
      {
        id: "b4",
        code: "WHERE department = 'IT' OR hire_year < 2023;",
        order_index: null,
        is_distractor: true,
      },
    ],
    explanation:
      "Kết hợp điều kiện AND để chỉ tăng lương cho nhân viên phòng IT vào làm trước năm 2023.",
    sandbox_verified: true,
  };

  const sql3Content: SqlContent = {
    title: "SQL-DEMO-012: Tạo bảng hệ thống quản lý đơn hàng",
    prompt_markdown:
      "Viết lệnh DDL tạo hai bảng theo chuẩn MySQL 8.0: Bảng `users` gồm `user_id INT` (khóa chính), `email VARCHAR(150)` (NOT NULL, UNIQUE); Bảng `purchase_orders` gồm `order_id INT` (khóa chính), `user_id INT` (NOT NULL, khóa ngoại tham chiếu `users(user_id)`), `total_price DECIMAL(12,2)` (NOT NULL, ràng buộc `CHECK (total_price >= 0)`).",
    grading_mode: "ddl",
    check_order: false,
    strict_column_names: true,
    target_tables: ["users", "purchase_orders"],
    setup_ddl_sql: "",
    seed_dml_sql: "",
    ddl_assertions: {
      expected_tables: ["users", "purchase_orders"],
      valid_inserts: [
        "INSERT INTO users (user_id, email) VALUES (1, 'sv1@ptit.edu.vn');",
        "INSERT INTO purchase_orders (order_id, user_id, total_price) VALUES (10, 1, 150000.00);",
      ],
      invalid_inserts_must_fail: [
        "INSERT INTO users (user_id, email) VALUES (2, 'sv1@ptit.edu.vn');",
        "INSERT INTO purchase_orders (order_id, user_id, total_price) VALUES (11, 999, 50000.00);",
        "INSERT INTO purchase_orders (order_id, user_id, total_price) VALUES (12, 1, -100.00);",
      ],
    },
    reference_sql: `CREATE TABLE users (
  user_id INT PRIMARY KEY,
  email VARCHAR(150) NOT NULL UNIQUE
);

CREATE TABLE purchase_orders (
  order_id INT PRIMARY KEY,
  user_id INT NOT NULL,
  total_price DECIMAL(12, 2) NOT NULL,
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(user_id),
  CONSTRAINT chk_total_price CHECK (total_price >= 0)
);`,
    faded_template:
      "CREATE TABLE users ( user_id INT PRIMARY KEY, email VARCHAR(150) ___ ___ ); CREATE TABLE purchase_orders ( order_id INT PRIMARY KEY, user_id INT NOT NULL, total_price DECIMAL(12,2) NOT NULL, FOREIGN KEY (___) REFERENCES users(___), CHECK (___) );",
    parsons_blocks: [
      {
        id: "b1",
        code: "CREATE TABLE users ( user_id INT PRIMARY KEY, email VARCHAR(150) NOT NULL UNIQUE );",
        order_index: 1,
        is_distractor: false,
      },
      {
        id: "b2",
        code: "CREATE TABLE purchase_orders (",
        order_index: 2,
        is_distractor: false,
      },
      {
        id: "b3",
        code: "order_id INT PRIMARY KEY, user_id INT NOT NULL, total_price DECIMAL(12, 2) NOT NULL,",
        order_index: 3,
        is_distractor: false,
      },
      {
        id: "b4",
        code: "CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(user_id),",
        order_index: 4,
        is_distractor: false,
      },
      {
        id: "b5",
        code: "CONSTRAINT chk_total_price CHECK (total_price >= 0) );",
        order_index: 5,
        is_distractor: false,
      },
      {
        id: "b6",
        code: "CONSTRAINT fk_orders_user FOREIGN KEY (order_id) REFERENCES users(user_id),",
        order_index: null,
        is_distractor: true,
      },
    ],
    explanation:
      "Khai báo đầy đủ khóa chính, UNIQUE trên email, khóa ngoại user_id tham chiếu users(user_id) và ràng buộc CHECK (total_price >= 0).",
    sandbox_verified: true,
  };

  const itemSeeds = [
    {
      id: "mcq_trr2_01",
      userId,
      subjectId: "subj_trr2",
      documentId: null,
      itemType: "mcq" as const,
      topicTag: "Đồ thị Euler & Hamilton",
      taxonomyTag: null,
      difficultyLevel: 2,
      confidenceScore: "0.98",
      contentJson: mcq1Content,
      sourceChunkIds: null,
      isVerified: true,
    },
    {
      id: "mcq_mmt_02",
      userId,
      subjectId: "subj_mmt",
      documentId: "doc_mmt_seed",
      itemType: "mcq" as const,
      topicTag: "Chia mạng con IPv4",
      taxonomyTag: null,
      difficultyLevel: 2,
      confidenceScore: "0.96",
      contentJson: mcq2Content,
      sourceChunkIds: [{ chunk_id: "chunk_mmt_01", page_number: 18 }],
      isVerified: true,
    },
    {
      id: "mcq_csdl_03",
      userId,
      subjectId: "subj_csdl",
      documentId: "doc_csdl_seed",
      itemType: "mcq" as const,
      topicTag: "Chuẩn hóa & Phụ thuộc hàm",
      taxonomyTag: null,
      difficultyLevel: 2,
      confidenceScore: "0.81",
      contentJson: mcq3Content,
      sourceChunkIds: [{ chunk_id: "chunk_csdl_01", page_number: 42 }],
      isVerified: false,
    },
    {
      id: "essay_csdl_01",
      userId,
      subjectId: "subj_csdl",
      documentId: "doc_csdl_seed",
      itemType: "essay" as const,
      topicTag: "Giao dịch & ACID",
      taxonomyTag: null,
      difficultyLevel: 2,
      confidenceScore: "1.00",
      contentJson: essay1Content,
      sourceChunkIds: [{ chunk_id: "chunk_csdl_01", page_number: 42 }],
      isVerified: true,
    },
    {
      id: "essay_mmt_01",
      userId,
      subjectId: "subj_mmt",
      documentId: "doc_mmt_seed",
      itemType: "essay" as const,
      topicTag: "Bắt tay 3 bước TCP",
      taxonomyTag: null,
      difficultyLevel: 2,
      confidenceScore: "1.00",
      contentJson: essay2Content,
      sourceChunkIds: [{ chunk_id: "chunk_mmt_01", page_number: 18 }],
      isVerified: true,
    },
    {
      id: "sql_demo_003",
      userId,
      subjectId: "subj_csdl",
      documentId: null,
      itemType: "sql" as const,
      topicTag: "Truy vấn tổng hợp",
      taxonomyTag: "02_aggregation" as const,
      difficultyLevel: 2,
      confidenceScore: "1.00",
      contentJson: sql1Content,
      sourceChunkIds: null,
      isVerified: true,
    },
    {
      id: "sql_demo_008",
      userId,
      subjectId: "subj_csdl",
      documentId: null,
      itemType: "sql" as const,
      topicTag: "Cập nhật dữ liệu DML",
      taxonomyTag: "01_modification" as const,
      difficultyLevel: 1,
      confidenceScore: "1.00",
      contentJson: sql2Content,
      sourceChunkIds: null,
      isVerified: true,
    },
    {
      id: "sql_demo_012",
      userId,
      subjectId: "subj_csdl",
      documentId: null,
      itemType: "sql" as const,
      topicTag: "Thiết kế bảng DDL",
      taxonomyTag: "01_modification" as const,
      difficultyLevel: 2,
      confidenceScore: "1.00",
      contentJson: sql3Content,
      sourceChunkIds: null,
      isVerified: true,
    },
  ];

  for (const item of itemSeeds) {
    await appDb
      .insert(studyItems)
      .values(item)
      .onDuplicateKeyUpdate({
        set: {
          topicTag: item.topicTag,
          taxonomyTag: item.taxonomyTag,
          difficultyLevel: item.difficultyLevel,
          confidenceScore: item.confidenceScore,
          contentJson: item.contentJson,
          sourceChunkIds: item.sourceChunkIds,
          isVerified: item.isVerified,
        },
      });
  }

  const verifiedItemIds = itemSeeds
    .filter((item) => item.isVerified)
    .map((item) => item.id);

  for (const itemId of verifiedItemIds) {
    const cardId = `card_${itemId}`;
    await appDb
      .insert(fsrsCards)
      .values({
        id: cardId,
        userId,
        studyItemId: itemId,
        state: "new",
        due: now,
        stability: 0,
        difficulty: 0,
        elapsedDays: 0,
        scheduledDays: 0,
        reps: 0,
        lapses: 0,
        consecutiveAgain: 0,
        lastReview: null,
      })
      .onDuplicateKeyUpdate({
        set: {
          due: now,
        },
      });
  }

  console.log(
    `[SEED] Hoan tat nap du lieu mau: 3 mon hoc, 2 tai lieu, 2 chunks, ${itemSeeds.length} study_items, ${verifiedItemIds.length} fsrs_cards.`
  );
}

async function main() {
  const { appDb, appPool } = await import("./index");
  try {
    await seed(appDb, appPool);
  } finally {
    await appPool.end();
  }
}

main().catch((error) => {
  console.error("[SEED_ERROR]", error);
  process.exitCode = 1;
});
