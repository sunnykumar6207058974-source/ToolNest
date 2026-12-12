import { WorkflowSpotlight } from "@/components/WorkflowSpotlight";
import type { Metadata } from "next";
import { resolveSiteUrl } from "@/lib/site";
import { ClosingCta } from "@/components/ClosingCta";
import { FaqSection } from "@/components/FaqSection";
import { HomeExperience } from "@/components/HomeExperience";
import { WhyToolNest } from "@/components/WhyToolNest";

const verification = process.env.GOOGLE_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  verification: verification ? { google: verification } : undefined,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "ToolNest — Free PDF Maker, Image Resizer & Online Tools",
    description:
      "Turn photos into PDFs, merge scans and resize images in your browser. Start for free without an account.",
    url: "/",
  },
};

export default function HomePage() {
  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: "ToolNest",
        url: resolveSiteUrl() + "/",
      }).replace(/</g, "\\u003c") }} />
      <HomeExperience />
      <WorkflowSpotlight />
      <WhyToolNest />
      <FaqSection />
      <ClosingCta />
    </main>
  );
}
