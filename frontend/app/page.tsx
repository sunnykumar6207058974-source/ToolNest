import { WorkflowSpotlight } from "@/components/WorkflowSpotlight";
import type { Metadata } from "next";
import { ClosingCta } from "@/components/ClosingCta";
import { FaqSection } from "@/components/FaqSection";
import { HomeExperience } from "@/components/HomeExperience";
import { WhyToolNest } from "@/components/WhyToolNest";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "ToolNest — Online tools for everyday work",
    description:
      "Merge PDFs, compress files, resize images, and analyze text right in your browser. Files stay private on your device.",
    url: "/",
  },
};

export default function HomePage() {
  return (
    <main>
      <HomeExperience />
      <WorkflowSpotlight />
      <WhyToolNest />
      <FaqSection />
      <ClosingCta />
    </main>
  );
}
