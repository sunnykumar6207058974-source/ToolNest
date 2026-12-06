import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { AuthProvider } from "@/components/AuthProvider";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  weight: ["400", "500"],
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
  "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "ToolNest — Online tools for everyday work",
    template: "%s — ToolNest",
  },
  description:
    "Compress PDFs, merge documents, optimize and resize images, and count words right in your browser. Signed-in users can revisit saved results.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: "ToolNest",
    title: "ToolNest — Online tools for everyday work",
    description:
      "Warm, browser-first PDF, image, and text tools built for everyday work with on-device processing.",
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "ToolNest — Online tools for everyday work",
    description:
      "Merge PDFs, compress files, resize images, and analyze text privately in your browser.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable}`}
    >
      <body className="flex min-h-screen flex-col bg-[#F2ECE0] text-[#0A0908] antialiased">
        <AuthProvider>
          <Navbar />
          <div className="flex-1">{children}</div>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
