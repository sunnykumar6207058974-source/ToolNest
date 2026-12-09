import Link from "next/link";
import { FolderArchive, Layers, ShieldCheck } from "lucide-react";

const SPOTLIGHT_ITEMS = [
  {
    icon: Layers,
    title: "Make every version",
    copy: "Square, portrait, vertical, or your custom sizes.",
  },
  {
    icon: FolderArchive,
    title: "Keep the delivery tidy",
    copy: "Consistent filenames, folders by size, and a CSV report.",
  },
  {
    icon: ShieldCheck,
    title: "Keep the originals private",
    copy: "Images are processed on your device. Signed-in exports save to your private dashboard.",
  },
];

export function WorkflowSpotlight() {
  return (
    <section className="border-y border-[#B3AFA4]/45 bg-[#614035] py-14 text-[#FAF9F6] sm:py-20">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 sm:px-8 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="text-sm font-medium uppercase tracking-widest text-[#F2ECE0]">
            New · Image Pack Studio
          </p>
          <h2 className="mt-4 font-serif text-4xl leading-tight sm:text-5xl">
            Prepare the whole collection.
            <br />
            Then get back to your work.
          </h2>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#F2ECE0]">
            One product shoot. A week of posts. A client’s new website. Create
            every image size, add a text watermark, and hand over one neatly
            organized ZIP.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/tools/image-pack"
              className="rounded-full bg-[#FAF9F6] px-5 py-3 text-sm font-medium text-[#614035]"
            >
              Try Image Pack Studio
            </Link>
            <Link
              href="/workflows"
              className="rounded-full border border-[#F2ECE0]/60 px-5 py-3 text-sm font-medium"
            >
              Explore workflows
            </Link>
          </div>
          <p className="mt-4 text-sm text-[#F2ECE0]">
            Free beta · Guest exports stay on your device
          </p>
        </div>

        <div className="rounded-2xl border border-[#F2ECE0]/25 bg-[#FAF9F6] p-6 text-[#0A0908] sm:p-8">
          <p className="text-sm font-medium text-[#614035]">
            FROM SHOOT TO HANDOFF
          </p>
          <h3 className="mt-3 font-serif text-3xl">
            12 photos. 3 sizes. 1 pack.
          </h3>
          <p className="mt-3 text-sm leading-relaxed text-[#57524B]">
            Example workflow: generate 36 exports from your 12 source images. No
            switching tools between each size.
          </p>
          <ul className="mt-6 space-y-5">
            {SPOTLIGHT_ITEMS.map(({ icon: Icon, title, copy }) => (
              <li key={title} className="flex items-start gap-3">
                <Icon
                  className="mt-1 h-5 w-5 shrink-0 text-[#A56041]"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-base font-medium">{title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-[#57524B]">
                    {copy}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
