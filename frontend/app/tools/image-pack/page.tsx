import type { Metadata } from "next";
import Link from "next/link";
import { ImagePackWorkbench } from "@/components/ImagePackWorkbench";

export const metadata: Metadata = {
  title: "Batch Image Packs — Resize, Brand & Export",
  description:
    "Create multiple sizes from every image, add a text watermark, rename exports, and download an organized ZIP with a CSV report. Private browser processing.",
  alternates: { canonical: "/tools/image-pack" },
  openGraph: {
    title: "Batch Image Packs — ToolNest",
    description: "One batch. Every size. Ready to publish.",
    url: "/tools/image-pack",
  },
};

const PACK_BENEFITS = [
  [
    "Choose a repeatable job",
    "Start with a product, social, or website recipe. Add your own sizes when your publishing requirements differ.",
  ],
  [
    "Review before publishing",
    "Keep the full image with padding or use a center crop. Small sources may look soft when enlarged; every output has a preview.",
  ],
  [
    "Keep the handoff organized",
    "The ZIP groups files by output size. Its CSV lists source names, dimensions, byte sizes, and which images were enlarged. It stays on your device.",
  ],
];

export default async function ImagePackPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  const { template } = await searchParams;

  return (
    <main>
      <section className="border-b border-[#B3AFA4]/45 bg-[#F2ECE0] py-12 sm:py-16">
        <div className="mx-auto max-w-4xl px-5 text-center sm:px-8">
          <p className="text-sm font-medium uppercase tracking-widest text-[#614035]">
            Image Pack Studio · Free beta
          </p>
          <h1 className="mt-5 font-serif text-4xl tracking-tight sm:text-6xl">
            One batch. Every size.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[#57524B]">
            Turn a folder of images into a ready-to-publish collection. Resize,
            add your name, organize filenames, and export every version in one
            ZIP.
          </p>
          <p className="mt-4 text-sm text-[#614035]">
            Free local exports · Pro cloud recipes and logo kits are optional
          </p>
        </div>
      </section>

      <section className="bg-[#F4F4EF] py-10 sm:py-14">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <ImagePackWorkbench
            key={template || "shop"}
            initialTemplate={template}
          />
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-8 px-5 py-14 sm:px-8 md:grid-cols-3">
        {PACK_BENEFITS.map(([title, copy]) => (
          <div key={title}>
            <h2 className="font-serif text-2xl">{title}</h2>
            <p className="mt-3 text-base leading-relaxed text-[#57524B]">
              {copy}
            </p>
          </div>
        ))}
      </section>

      <p className="px-5 pb-14 text-center text-sm text-[#57524B]">
        Need a strict KB limit? Use{" "}
        <Link
          className="text-[#614035] underline"
          href="/tools/image-compressor"
        >
          Image Compressor
        </Link>
        . Need just one size? Use{" "}
        <Link className="text-[#614035] underline" href="/tools/image-resizer">
          Image Resizer
        </Link>
        .
      </p>
    </main>
  );
}
