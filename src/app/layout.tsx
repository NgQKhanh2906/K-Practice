import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { ColdStartBanner } from "@/components/layout/cold-start-banner";
import { NavigationProvider } from "@/components/layout/navigation-progress";
import { ToastProvider } from "@/components/ui/toast";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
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
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  ),
  title: {
    default: "K-Practice — Susun-Susun Nature Study & SQL Lab Studio",
    template: "%s — K-Practice",
  },
  description:
    "Nền tảng ôn thi đại học khối CNTT: Số hóa đề thi LaTeX, Tự luận RAG Tiếng Việt, SQL Lab DBLab PTIT và Lịch ôn FSRS.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32 48x48" },
      { url: "/icon.png", type: "image/png", sizes: "192x192" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/icon.png", sizes: "192x192", type: "image/png" }],
  },
  openGraph: {
    title: "K-Practice — Susun-Susun Nature Study & SQL Lab Studio",
    description:
      "Nền tảng ôn thi đại học khối CNTT: Số hóa đề thi LaTeX, Tự luận RAG Tiếng Việt, SQL Lab DBLab PTIT và Lịch ôn FSRS.",
    images: [
      {
        url: "/og-cover.png",
        width: 1200,
        height: 630,
        alt: "K-Practice Susun-Susun Nature Studio",
      },
    ],
    locale: "vi_VN",
    type: "website",
  },
};

const JSON_LD_APP = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "K-Practice",
  applicationCategory: "EducationalApplication",
  operatingSystem: "Web",
  inLanguage: "vi",
  description:
    "Nền tảng ôn thi đại học khối CNTT: Trắc nghiệm LaTeX, Tự luận dẫn chứng giáo trình, SQL Lab MySQL 8.0 và Lịch ôn FSRS.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "VND",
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
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD_APP) }}
        />
        <ToastProvider>
          <NavigationProvider>
            <ColdStartBanner />
            {children}
          </NavigationProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
