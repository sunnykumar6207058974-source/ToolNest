import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How ToolNest Handles Your Data",
  description:
    "What stays on your device, what is saved to your workspace, and how Pro early-access responses are used.",
  alternates: { canonical: "/privacy" },
};

const PRIVACY_SECTIONS = [
  {
    title: "Files and text you process",
    body: "PDFs, images, filenames, and text entered into the tools are processed in your browser. They are not uploaded to ToolNest for processing. PDF Maker uploads a PDF only when you choose Save to dashboard while signed in. When signed in, image pack exports, image resize, image compression, PDF compression and PDF merge results are automatically saved to your private account, including the original when compression produces no smaller file. Only you can retrieve or delete them from My private files on your dashboard. You can also upload PDFs and images directly from My private files. Large saved files use private Vercel Blob storage, with ownership records in the database. Guest results remain on the device. Refreshing or closing a tool clears its in-memory files and results.",
  },
  {
    title: "Your optional account",
    body: "Signing up stores your name, email, a password hash, and session records on the server. Your compressor and resizer presets and lightweight activity summaries are also saved to your account. Activity records contain counts and settings rather than file contents, document text, or source filenames. You can delete saved presets and activity through your dashboard.",
  },
  {
    title: "Image Pack Studio recipes",
    body: "Recipes in Image Pack Studio are stored in this browser’s local storage. They include the recipe name, dimensions, format, quality, background, filename prefix, and watermark text. They do not include images or source filenames. Delete them in the studio or clear this site’s browser storage. They do not currently sync with your account.",
  },
  {
    title: "Email and account security",
    body: "ToolNest uses the email address you provide for account verification, password resets and workspace invitations. We use Resend to submit these messages when delivery is configured. We store hashes of account links. Reset links expire after 30 minutes, verification links after 24 hours and workspace invitations after seven days. Do not share these links.",
  },
  {
    title: "Your choices and data requests",
    body: "You can delete private files, presets and activity from your dashboard. Account data and saved results persist across sessions. Contact us from your account email for help with data access, corrections or account deletion. We may need to verify ownership and retain records required for billing or legal obligations.",
  },
  {
    title: "Cookies and connections",
    body: "ToolNest uses session and security cookies to keep account requests authenticated and protect forms. Visiting the website makes normal network requests for pages and application assets. The browser-local processing claim concerns your file contents, not an absence of all network traffic.",
  },
  {
    title: "Pro workspaces and billing",
    body: "Pro recipe settings and uploaded logo kits are stored on the server and shared with workspace members. Logo uploads require explicit confirmation. Invitation emails and hashed tokens are stored for team access. Razorpay processes checkout requests. ToolNest stores order and subscription identifiers, payment status and expiry. Shared workspace assets are visible to workspace members. Private dashboard files belong to the individual account.",
  },
  {
    id: "early-access",
    title: "Pro early-access interest",
    body: "Submitting the optional interest form saves your email, selected use case, requested feature, consent version, and submission time in ToolNest’s database. These are used to prioritize Pro and contact you about early access. Submitting does not create an account, payment, or subscription. The form does not send an automated email. Responses are not publicly listed.",
  },
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="text-sm font-medium uppercase tracking-widest text-[#614035]">
        Clear about your data
      </p>
      <h1 className="mt-5 font-serif text-4xl sm:text-5xl">
        How we handle your data
      </h1>
      <p className="mt-5 text-base leading-relaxed text-[#57524B]">
        Here is how the current ToolNest features handle information.
      </p>

      <div className="mt-10 space-y-9">
        {PRIVACY_SECTIONS.map((section) => (
          <section
            key={section.title}
            id={section.id}
            className={section.id ? "scroll-mt-24" : undefined}
          >
            <h2 className="font-serif text-2xl">{section.title}</h2>
            <p className="mt-3 text-base leading-relaxed text-[#57524B]">
              {section.body}
            </p>
          </section>
        ))}
      </div>

      <p className="mt-8 text-sm"><Link href="/cookies" className="underline">Cookie details</Link> · <Link href="/contact" className="underline">Contact ToolNest about privacy</Link></p>
      <Link
        href="/tools"
        className="mt-10 inline-block rounded-full bg-[#0A0908] px-6 py-3 text-sm text-[#FAF9F6]"
      >
        Back to the tools
      </Link>
    </main>
  );
}
