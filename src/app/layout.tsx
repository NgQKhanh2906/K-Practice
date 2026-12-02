import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import { ColdStartBanner } from "@/components/layout/cold-start-banner";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "K-Practice — All-in-One Exam Prep & SQL Lab Studio",
  description:
    "Nền tảng ôn thi đại học khối CNTT: Số hóa đề thi LaTeX, Tự luận RAG Tiếng Việt, SQL Lab DBLab PTIT và Lịch ôn FSRS.",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "32x32" },
    ],
  },
  openGraph: {
    title: "K-Practice — All-in-One Exam Prep & SQL Lab Studio",
    description:
      "Nền tảng ôn thi đại học khối CNTT: Số hóa đề thi LaTeX, Tự luận RAG Tiếng Việt, SQL Lab DBLab PTIT và Lịch ôn FSRS.",
    images: [
      {
        url: "/og-cover.png",
        width: 1200,
        height: 630,
        alt: "K-Practice Academic Focus Studio",
      },
    ],
    locale: "vi_VN",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased">
        <ColdStartBanner />
        {children}
      </body>
    </html>
  );
}
