import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "K-Practice — Không gian Ôn thi & SQL Lab Studio",
    short_name: "K-Practice",
    description:
      "Nền tảng ôn thi đại học khối CNTT: Trắc nghiệm LaTeX, Tự luận dẫn chứng giáo trình, SQL Lab MySQL 8.0 và Lịch ôn tập FSRS.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#EAF4FB",
    theme_color: "#1B6B74",
    lang: "vi",
    icons: [
      {
        src: "/icon.png",
        sizes: "192x192",
        type: "image/png",
      },
    ],
  };
}
