import type {
  BankManifestItem,
  SourceInventoryItem,
  StudyGuideV1,
} from "./types";

export const SAMPLE_SOURCE_INVENTORY: SourceInventoryItem[] = [
  {
    id: "src-tb",
    title: "Giáo trình Hệ điều hành & Kiến trúc Hệ thống (PTIT)",
    type: "textbook",
    fileName: "giao-trinh-he-dieu-hanh.pdf",
    pageCount: 210,
    pageOffset: 4,
    citationExample: "tr.45 | PDF 49",
  },
  {
    id: "src-bank",
    title: "Ngân hàng câu hỏi ôn tập Hệ điều hành (60 câu)",
    type: "question_bank",
    fileName: "ngan-hang-cau-hoi-hdh.docx",
    pageCount: 18,
  },
];

export const SAMPLE_BANK_MANIFEST: BankManifestItem[] = [
  {
    questionId: "1.1",
    questionSummary:
      "Trình bày khái niệm hệ thống tập tin (File System) và 4 ưu điểm chính khi dùng tệp so với lưu trữ thô.",
    questionType: "essay",
    bankAnswer:
      "File System tổ chức dữ liệu bền vững thành các tệp có tên và thư mục; 4 ưu điểm: độc lập thiết bị, đặt tên gợi nhớ, bảo vệ phân quyền, truy cập đồng thời an toàn.",
  },
  {
    questionId: "1.4",
    questionSummary:
      "So sánh cấp phát liên tục (Contiguous), danh sách liên kết (Linked) và i-node về tốc độ truy cập ngẫu nhiên và phân mảnh.",
    questionType: "essay",
    bankAnswer:
      "Contiguous: truy cập ngẫu nhiên O(1), phân mảnh ngoài. Linked: tuần tự O(n), không phân mảnh ngoài. i-node: truy cập trực tiếp/gián tiếp nhanh, hỗ trợ tệp lớn.",
  },
  {
    questionId: "2.3",
    questionSummary:
      "Tính kích thước tệp tối đa với hệ thống dùng i-node (12 con trỏ trực tiếp, 1 gián tiếp cấp 1, 1 gián tiếp cấp 2, kích thước khối 4 KB, con trỏ 4 Bytes).",
    questionType: "calculation",
    bankAnswer:
      "Số con trỏ mỗi khối = 4096 / 4 = 1024 = 2^{10}. Tổng số khối = 12 + 2^{10} + 2^{20}. Kích thước tối đa xấp xỉ 4 GB.",
  },
  {
    questionId: "3.2",
    questionSummary:
      "Phân biệt các trạng thái tiến trình và điều kiện chuyển trạng thái Running -> Blocked / Ready.",
    questionType: "essay",
    bankAnswer:
      "3 trạng thái chính: Running, Ready, Blocked. Running -> Blocked khi chờ I/O; Running -> Ready khi hết quantum thời gian.",
    distractorTraps: [
      "Blocked KHÔNG chuyển trực tiếp sang Running mà phải qua Ready.",
    ],
  },
];

export const SAMPLE_STUDY_GUIDE: StudyGuideV1 = {
  schemaVersion: "1.0.0",
  metadata: {
    slug: "he-dieu-hanh-source-of-truth-mau",
    subjectCode: "INT1319",
    subjectName: "Hệ điều hành (Đề cương Chuẩn hóa Mẫu)",
    subtitle: "Source of Truth — Biên soạn theo chuẩn exam-guide-orchestrator",
    headerLeft: "K-PRACTICE SOURCE OF TRUTH",
    headerRight: "INT1319 · HỆ ĐIỀU HÀNH",
    language: "vi",
    profile: "A_STEM_ESSAY",
    pdfPreset: "a4-source-of-truth",
    pageSize: "A4",
    columns: 1,
    generatedAt: "2026-12-13T09:00:00.000Z",
    sources: [
      {
        id: "src-tb",
        title: "Giáo trình Hệ điều hành (PTIT)",
        type: "textbook",
        fileName: "giao-trinh-he-dieu-hanh.pdf",
        pageOffset: 4,
      },
      {
        id: "src-bank",
        title: "Ngân hàng câu hỏi ôn tập",
        type: "question_bank",
        fileName: "ngan-hang-cau-hoi-hdh.docx",
      },
    ],
    stats: {
      totalBankQuestions: 4,
      coveredQuestions: 4,
      coveragePercent: 100,
      sectionCount: 5,
      diagramCount: 1,
      discrepancyCount: 1,
    },
  },
  sections: [
    {
      id: "chuong-1-file-system",
      parentId: null,
      level: 1,
      number: "CHƯƠNG I.",
      title: "HỆ THỐNG TẬP TIN (FILE SYSTEM)",
      pedagogicalTag: "Why",
      questionIds: ["1.1", "1.4", "2.3"],
      sourcePages: { textbook: "tr.120-145", pdf: "PDF 124-149" },
      blocks: [
        {
          type: "definition_card",
          term: "Bản chất & Lý do tồn tại của Hệ thống Tập tin",
          englishTerm: "File System",
          definition:
            "Bộ nhớ chính (RAM) bị mất dữ liệu khi mất điện và có dung lượng hạn chế. **Hệ thống tập tin (File System)** tồn tại như lớp trừu tượng hóa trên đĩa từ/SSD để lưu trữ dữ liệu **bền vững**, đặt tên gợi nhớ, phân quyền truy cập và cho phép nhiều tiến trình dùng chung an toàn.",
          note: "Mở đầu tuyến tính: từ nhu cầu lưu trữ lâu dài của tiến trình dẫn tới kiến trúc tệp và cấu trúc cấp phát khối (block).",
        },
      ],
    },
    {
      id: "sec-1-1-khai-niem-va-uu-diem",
      parentId: "chuong-1-file-system",
      level: 2,
      number: "1.",
      title: "Khái niệm tệp và 4 ưu điểm cốt lõi",
      pedagogicalTag: "What",
      questionIds: ["1.1"],
      bankCoverageNote: "Trọng tâm câu 1.1",
      sourcePages: { textbook: "tr.121-123", pdf: "PDF 125-127" },
      blocks: [
        {
          type: "bullet_list",
          title: "4 ưu điểm bắt buộc nêu đủ khi trả lời câu 1.1",
          items: [
            {
              label: "Độc lập thiết bị vật lý",
              text: "Ứng dụng đọc/ghi qua tên tệp logic mà không cần biết số sector hay cylinder.",
            },
            {
              label: "Đặt tên gợi nhớ & phân cấp",
              text: "Tổ chức theo cây thư mục (directory tree) giúp tra cứu nhanh.",
            },
            {
              label: "Bảo vệ và phân quyền",
              text: "Kiểm soát quyền `r/w/x` theo người dùng và nhóm.",
            },
            {
              label: "Truy cập đồng thời an toàn",
              text: "Cơ chế khóa tệp (file locking) tránh xung đột ghi.",
            },
          ],
        },
        {
          type: "exam_trap",
          severity: "discrepancy",
          title: "Sai lệch ký tự cấm trong tên tệp EXT3/EXT4",
          content:
            "Giáo trình in cũ liệt kê nhầm dấu cách là ký tự cấm ở Linux EXT3; thực tế EXT3/EXT4 **chỉ cấm 2 ký tự** là `/` (dấu phân cách đường dẫn) và `\\0` (null byte). Cần ghi chú rõ cả hai khi làm bài tự luận.",
          relatedQuestionIds: ["1.1"],
        },
      ],
    },
    {
      id: "sec-1-2-cap-phat-va-inode",
      parentId: "chuong-1-file-system",
      level: 2,
      number: "2.",
      title: "Cấu trúc cấp phát khối đĩa và tính toán i-node",
      pedagogicalTag: "How",
      questionIds: ["1.4", "2.3"],
      bankCoverageNote: "Dùng trong câu 1.4 và bài tập 2.3",
      sourcePages: { textbook: "tr.132-141", pdf: "PDF 136-145" },
      blocks: [
        {
          type: "comparison_table",
          caption: "So sánh 3 phương pháp cấp phát khối đĩa (Câu 1.4)",
          headers: [
            "Phương pháp",
            "Truy cập ngẫu nhiên",
            "Phân mảnh ngoài",
            "Chi phí con trỏ",
          ],
          rows: [
            [
              "**Liên tục (Contiguous)**",
              "Rất nhanh $O(1)$",
              "Có (nặng)",
              "Thấp (chỉ cần start + length)",
            ],
            [
              "**Danh sách liên kết (Linked)**",
              "Chậm $O(n)$",
              "Không",
              "Tốn 1 con trỏ mỗi block",
            ],
            [
              "**i-node (Indexed)**",
              "Nhanh (trực tiếp + gián tiếp)",
              "Không",
              "Chỉ nạp i-node của tệp đang mở",
            ],
          ],
        },
        {
          type: "math_block",
          label: "Công thức số con trỏ trên một khối chỉ mục",
          latex: "N_{\\text{ptr}} = \\frac{B_{\\text{block}}}{S_{\\text{ptr}}} = \\frac{4096}{4} = 1024 = 2^{10}",
          variables: [
            {
              symbol: "B_{\\text{block}}",
              meaning: "Kích thước một khối đĩa (block size)",
              unit: "Bytes",
            },
            {
              symbol: "S_{\\text{ptr}}",
              meaning: "Kích thước một con trỏ địa chỉ khối",
              unit: "Bytes",
            },
          ],
        },
        {
          type: "worked_example",
          title: "Tính kích thước tệp tối đa theo cấu trúc i-node",
          questionRef: "Câu 2.3",
          problem:
            "Một hệ thống tệp dùng i-node có 12 con trỏ trực tiếp, 1 con trỏ gián tiếp cấp 1, 1 con trỏ gián tiếp cấp 2. Kích thước khối $B = 4\\text{ KB} = 2^{12}\\text{ Bytes}$, kích thước mỗi con trỏ $S = 4\\text{ Bytes}$. Tính kích thước tệp tối đa.",
          steps: [
            "Số con trỏ trong 1 khối gián tiếp: $N = 2^{12} / 4 = 2^{10} = 1024$ con trỏ.",
            "Số khối từ 12 con trỏ trực tiếp: $12$ khối.",
            "Số khối từ 1 gián tiếp cấp 1: $2^{10}$ khối.",
            "Số khối từ 1 gián tiếp cấp 2: $(2^{10})^2 = 2^{20}$ khối.",
            "Tổng số khối tối đa: $12 + 2^{10} + 2^{20} = 1\\,049\\,612$ khối.",
          ],
          finalAnswer:
            "Kích thước tệp tối đa = $(12 + 2^{10} + 2^{20}) \\times 4\\text{ KB} \\approx 4\\text{ GB} + 4\\text{ MB} + 48\\text{ KB}$.",
        },
      ],
    },
    {
      id: "chuong-2-tien-trinh",
      parentId: null,
      level: 1,
      number: "CHƯƠNG II.",
      title: "QUẢN LÝ TIẾN TRÌNH (PROCESS MANAGEMENT)",
      pedagogicalTag: "Mechanism",
      questionIds: ["3.2"],
      sourcePages: { textbook: "tr.40-62", pdf: "PDF 44-66" },
      blocks: [
        {
          type: "definition_card",
          term: "Tiến trình (Process) và Chu trình chuyển trạng thái",
          englishTerm: "Process State Machine",
          definition:
            "Một **tiến trình** là một chương trình đang thực thi cùng không gian địa chỉ, thanh ghi và tài nguyên được cấp phát. Để tối ưu hiệu suất CPU khi có nhiều tác vụ chờ I/O, hệ điều hành điều phối tiến trình qua 3 trạng thái cơ bản: **Ready**, **Running** và **Blocked**.",
        },
        {
          type: "svg_diagram",
          id: "fig-process-states",
          caption: "Sơ đồ chuyển trạng thái tiến trình 3 trạng thái (Vẽ khi trả lời câu 3.2)",
          drawInExam: true,
          fallbackDescription:
            "Sơ đồ gồm 3 nút Ready, Running, Blocked: Ready -> Running (Điều phối chọn); Running -> Ready (Hết quantum); Running -> Blocked (Chờ I/O); Blocked -> Ready (Xong I/O).",
          svg: `<svg viewBox="0 0 680 220" xmlns="http://www.w3.org/2000/svg" style="background:#ffffff">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#1e293b"/>
    </marker>
  </defs>
  <rect x="40" y="75" width="140" height="52" rx="10" fill="#f8fafc" stroke="#1e293b" stroke-width="2"/>
  <text x="110" y="106" text-anchor="middle" font-family="Times New Roman, serif" font-size="15" font-weight="bold" fill="#0f172a">Ready</text>
  <rect x="270" y="25" width="140" height="52" rx="10" fill="#ecfdf5" stroke="#15803d" stroke-width="2"/>
  <text x="340" y="56" text-anchor="middle" font-family="Times New Roman, serif" font-size="15" font-weight="bold" fill="#14532d">Running</text>
  <rect x="500" y="75" width="140" height="52" rx="10" fill="#fef2f2" stroke="#b91c1c" stroke-width="2"/>
  <text x="570" y="106" text-anchor="middle" font-family="Times New Roman, serif" font-size="15" font-weight="bold" fill="#7f1d1d">Blocked</text>
  <path d="M 180 90 L 268 58" fill="none" stroke="#1e293b" stroke-width="1.8" marker-end="url(#arrow)"/>
  <text x="205" y="60" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" fill="#1e293b">Dispatch</text>
  <path d="M 270 42 L 170 74" fill="none" stroke="#1e293b" stroke-width="1.8" marker-end="url(#arrow)"/>
  <text x="210" y="34" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" fill="#1e293b">Timeout</text>
  <path d="M 410 58 L 500 90" fill="none" stroke="#1e293b" stroke-width="1.8" marker-end="url(#arrow)"/>
  <text x="468" y="60" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" fill="#1e293b">Chờ I/O</text>
  <path d="M 500 112 L 182 112" fill="none" stroke="#1e293b" stroke-width="1.8" marker-end="url(#arrow)"/>
  <text x="340" y="136" text-anchor="middle" font-family="Times New Roman, serif" font-size="14" fill="#1e293b">Hoàn tất I/O (Event Occurs)</text>
</svg>`,
        },
        {
          type: "exam_trap",
          severity: "trap",
          title: "Bẫy trắc nghiệm & tự luận: Blocked -> Running",
          content:
            "Tiến trình ở trạng thái **Blocked KHÔNG BAO GIỜ chuyển thẳng sang Running** khi I/O hoàn tất. Nó bắt buộc phải quay về hàng đợi **Ready** để chờ bộ lập lịch cấp CPU.",
          relatedQuestionIds: ["3.2"],
        },
      ],
    },
    {
      id: "sec-2-1-moc-phat-trien-hdh",
      parentId: "chuong-2-tien-trinh",
      level: 2,
      number: "1.",
      title: "Tiến hóa cơ chế điều phối (Timeline tham khảo)",
      pedagogicalTag: "Timeline",
      questionIds: ["3.2"],
      isBackgroundOnly: true,
      bankCoverageNote: "ghi cho đủ kiến thức - không hỏi trực tiếp trong ngân hàng",
      blocks: [
        {
          type: "timeline_item",
          dateLabel: "Thế hệ 2-3",
          headline: "Từ Batch Processing sang Multiprogramming & Time-Sharing",
          summary:
            "Multiprogramming giữ nhiều tiến trình trong RAM để không lãng phí CPU khi chờ I/O; Time-Sharing bổ sung lát cắt thời gian (quantum) tạo tương tác tức thời.",
          traps: [
            "Multiprogramming tối đa hóa hiệu suất CPU, còn Time-Sharing tối thiểu hóa thời gian phản hồi.",
          ],
        },
      ],
    },
  ],
  glossary: [
    {
      category: "term",
      key: "i-node (Index Node)",
      englishKey: "Index Node",
      summary:
        "Cấu trúc dữ liệu lưu siêu dữ liệu tệp (quyền, kích thước, thời gian) và bảng con trỏ tới các khối dữ liệu trên đĩa.",
      highlightKeywords: ["siêu dữ liệu", "con trỏ", "khối dữ liệu"],
      sourceRef: "tr.135 | PDF 139",
    },
    {
      category: "law",
      key: "Quy tắc chuyển trạng thái Blocked -> Ready",
      summary:
        "Khi sự kiện I/O hoàn tất, tiến trình chuyển từ **Blocked** sang **Ready**, không nhảy cóc sang **Running**.",
      highlightKeywords: ["Blocked", "Ready"],
      sourceRef: "tr.46 | PDF 50",
    },
  ],
  keywordIndex: [
    {
      keyword: "i-node",
      sectionIds: ["sec-1-2-cap-phat-va-inode"],
      textbookPages: "tr.135-141",
      pdfPages: "PDF 139-145",
    },
    {
      keyword: "Trạng thái tiến trình (Ready/Running/Blocked)",
      sectionIds: ["chuong-2-tien-trinh"],
      textbookPages: "tr.44-48",
      pdfPages: "PDF 48-52",
    },
  ],
  coverageMatrix: [
    {
      questionId: "1.1",
      questionSummary: "Khái niệm File System và 4 ưu điểm chính",
      questionType: "essay",
      answerSectionIds: ["chuong-1-file-system", "sec-1-1-khai-niem-va-uu-diem"],
      status: "covered_with_discrepancy",
      notes: "Đã gắn cảnh báo sai lệch ký tự cấm EXT3/EXT4.",
    },
    {
      questionId: "1.4",
      questionSummary: "So sánh Contiguous, Linked và i-node",
      questionType: "essay",
      answerSectionIds: ["sec-1-2-cap-phat-va-inode"],
      status: "covered",
    },
    {
      questionId: "2.3",
      questionSummary: "Tính kích thước tệp tối đa qua i-node",
      questionType: "calculation",
      answerSectionIds: ["sec-1-2-cap-phat-va-inode"],
      status: "covered",
    },
    {
      questionId: "3.2",
      questionSummary: "Trạng thái tiến trình và chuyển đổi trạng thái",
      questionType: "essay",
      answerSectionIds: ["chuong-2-tien-trinh"],
      status: "covered",
    },
  ],
  discrepancyLog: [
    {
      id: "D1",
      topic: "Ký tự cấm trong tên tệp hệ thống EXT3/EXT4",
      textbookClaim: "Giáo trình cũ ghi dấu cách (space) không được phép trong tên tệp.",
      bankClaim: "Chuẩn Linux EXT3/EXT4 chỉ cấm '/' và ký tự null '\\0'.",
      resolutionNote:
        "Trình bày theo chuẩn kỹ thuật Linux hiện hành và ghi chú đối chiếu sách giáo trình.",
      affectedQuestionIds: ["1.1"],
    },
  ],
};
