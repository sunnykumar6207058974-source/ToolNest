import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { AuthProvider } from "@/components/AuthProvider";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { resolveSiteUrl } from "@/lib/site";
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

const siteUrl = resolveSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "ToolNest — Free PDF Maker, Image Resizer & Online Tools",
    template: "%s — ToolNest",
  },
  description:
    "Create, merge and compress PDFs, resize photos to a target file size, and count words in your browser. Use the tools for free without signing up.",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/brand-logo-minimal.jpg", type: "image/jpeg" },
    ],
    apple: "/brand-logo-minimal.jpg",
  },
  openGraph: {
    type: "website",
    siteName: "ToolNest",
    title: "ToolNest — Free PDF Maker, Image Resizer & Online Tools",
    description:
      "Warm, browser-first PDF, image, and text tools built for everyday work with on-device processing.",
    url: "/",
    images: [
      {
        url: "/brand-logo-minimal.jpg",
        width: 1024,
        height: 1024,
        alt: "ToolNest",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ToolNest — Free PDF Maker, Image Resizer & Online Tools",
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
