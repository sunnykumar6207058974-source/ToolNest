import type { Metadata } from "next";
import Link from "next/link";
import { PACK_TEMPLATES } from "@/lib/imagePack";

export const metadata: Metadata = {
  title: "Workflows for Sellers, Creators & Client Work",
  description:
    "Prepare product collections, social campaigns, and website assets with repeatable image packs. Learn how to get consistent exports while keeping files private.",
  alternates: { canonical: "/workflows" },
  openGraph: {
    title: "ToolNest workflows",
    description: "Start with the job you need to finish.",
    url: "/workflows",
  },
};

const guides = [
  {
    id: "shop",
    audience: "For online sellers",
    title: "Launch a consistent product collection",
    problem:
      "Your product photos have different proportions, sizes, and names. Preparing every listing by hand gets repetitive.",
    steps: [
      "Choose the Product launch recipe and add your photos.",
      "Use ‘Keep the whole image’ so the product stays visible against a consistent background.",
      "Add a collection prefix, review your images, and download the product and thumbnail folders.",
    ],
    note: "These are useful starting dimensions, not a guarantee of marketplace compliance. Check your store’s current requirements before publishing.",
  },
  {
    id: "social",
    audience: "For creators & marketers",
    title: "Make a campaign’s image variations together",
    problem:
      "You need a square, portrait, and vertical version of the same campaign. Exporting each version separately repeats the setup.",
    steps: [
      "Choose the Social campaign recipe and add the campaign images.",
      "Choose padding to preserve everything, or center crop for a filled canvas. Add an optional text watermark.",
      "Check that faces and text remain visible in every preview, then download the whole campaign.",
    ],
    note: "Center cropping is automatic; it does not detect faces or reposition subjects. Adjust the source first if its important content is near an edge.",
  },
  {
    id: "web",
    audience: "For freelancers & small studios",
    title: "Hand over web assets people can actually find",
    problem:
      "Your client needs several sizes with consistent names. A folder of ‘final-final’ files makes the handoff harder than it needs to be.",
    steps: [
      "Choose Website assets, then add any custom sizes your design needs.",
      "Select WebP or JPEG, adjust quality, and give the batch a clear filename prefix.",
      "Review the outputs, save the recipe for next time, and hand over the ZIP with its dimensions-and-file-size report.",
    ],
    note: "A smaller image often helps a page load, but this tool does not audit a website or promise a speed score. Use Image Compressor for strict file-size targets.",
  },
];

export default function WorkflowsPage() {
  return (
    <main>
      <section className="border-b border-[#B3AFA4]/45 py-14 sm:py-20">
        <div className="mx-auto max-w-3xl px-5 text-center sm:px-8">
          <p className="text-sm font-medium uppercase tracking-widest text-[#614035]">
            Made for the work behind the files
          </p>
          <h1 className="mt-5 font-serif text-4xl sm:text-6xl">
            Start with a job.
            <br />
            Finish with a ready-to-use pack.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-[#57524B]">
            Three practical starting points for work you do more than once.
            Every workflow below is available in Image Pack Studio’s free beta.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-8 px-5 py-12 sm:px-8">
        {guides.map((guide) => (
          <section
            key={guide.id}
            id={guide.id}
            className="grid scroll-mt-24 gap-8 rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-6 sm:p-9 lg:grid-cols-2"
          >
            <div>
              <p className="text-sm font-medium text-[#614035]">
                {guide.audience}
              </p>
              <h2 className="mt-3 font-serif text-3xl sm:text-4xl">
                {guide.title}
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#57524B]">
                {guide.problem}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {PACK_TEMPLATES.find((t) => t.id === guide.id)!.sizes.map(
                  (size) => (
                    <span
                      key={size.id}
                      className="rounded-lg bg-[#F2ECE0] px-3 py-2 text-sm"
                    >
                      {size.label} · {size.width} × {size.height}
                    </span>
                  )
                )}
              </div>
              <Link
                href={`/tools/image-pack?template=${guide.id}`}
                className="mt-6 inline-block rounded-full bg-[#614035] px-5 py-3 text-sm font-medium text-[#FAF9F6]"
              >
                Use this workflow
              </Link>
            </div>

            <div>
              <h3 className="text-base font-medium">How to get it done</h3>
              <ol className="mt-4 list-decimal space-y-4 pl-5 text-base leading-relaxed text-[#57524B]">
                {guide.steps.map((step) => (
                  <li key={step} className="pl-1">
                    {step}
                  </li>
                ))}
              </ol>
              <p className="mt-6 border-t border-[#B3AFA4]/45 pt-4 text-sm leading-relaxed text-[#614035]">
                {guide.note}
              </p>
            </div>
          </section>
        ))}
      </div>

      <section className="bg-[#F4F4EF] px-5 py-14 text-center">
        <h2 className="font-serif text-3xl">Only need a quick fix?</h2>
        <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#57524B]">
          The five core tools still handle single jobs: merge or compress PDFs,
          compress or resize images, and check your writing.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/tools"
            className="rounded-full border border-[#B3AFA4] px-5 py-3 text-sm font-medium"
          >
            Browse all tools
          </Link>
          <Link
            href="/pricing#early-access"
            className="rounded-full bg-[#0A0908] px-5 py-3 text-sm font-medium text-[#FAF9F6]"
          >
            Help shape Pro
          </Link>
        </div>
      </section>
    </main>
  );
}
