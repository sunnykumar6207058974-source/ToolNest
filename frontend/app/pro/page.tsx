import type { Metadata } from "next";
import { ProWorkspace } from "@/components/ProWorkspace";

export const metadata: Metadata = {
  title: "Pro Workspace",
  robots: { index: false, follow: false },
};

export default function ProPage() {
  return (
    <main className="mx-auto max-w-5xl px-5 py-12">
      <h1 className="mb-6 font-serif text-4xl">
        Recipes, your brand, your team.
      </h1>
      <ProWorkspace />
    </main>
  );
}
