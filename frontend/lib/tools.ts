export type ToolCategory = "PDF" | "Image" | "Text";

export type ToolIconKey =
  | "pdf-compress"
  | "pdf-make"
  | "pdf-merge"
  | "image-compress"
  | "image-resize"
  | "word-count"
  | "image-pack";

export interface ToolItem {
  id: string;
  index: string;
  name: string;
  shortTitle: string;
  description: string;
  category: ToolCategory;
  categoryLabel: string;
  href: string;
  icon: ToolIconKey;
  formats: string[];
  keywords: string[];
  featured?: boolean;
  badgeColor: string;
}

export interface CategoryGroup {
  id: ToolCategory;
  name: string;
  eyebrow: string;
  description: string;
  toolNames: string[];
}

export interface WhyPillar {
  index: string;
  title: string;
  description: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export const TOOLS: ToolItem[] = [
  {
    id: "pdf-compressor",
    index: "01",
    name: "PDF Compressor",
    shortTitle: "Compress PDF",
    description:
      "Reduce PDF file size for email attachments and uploads while keeping typography and diagrams sharp.",
    category: "PDF",
    categoryLabel: "PDF Utilities",
    href: "/tools/pdf-compressor",
    icon: "pdf-compress",
    formats: ["PDF"],
    keywords: ["pdf", "compress", "shrink", "reduce", "size", "document", "optimize"],
    featured: true,
    badgeColor: "#9C1F12",
  },
  {
    id: "pdf-merger",
    index: "02",
    name: "PDF Merger",
    shortTitle: "Merge PDF",
    description:
      "Combine multiple PDF documents into one clean, ordered file with straightforward page sequencing.",
    category: "PDF",
    categoryLabel: "PDF Utilities",
    href: "/tools/pdf-merger",
    icon: "pdf-merge",
    formats: ["PDF"],
    keywords: ["pdf", "merge", "combine", "join", "pages", "document"],
    featured: true,
    badgeColor: "#A56041",
  },
  {
    id: "image-compressor",
    index: "03",
    name: "Image Compressor",
    shortTitle: "Compress Image",
    description:
      "Lower PNG, JPG, and WebP file weights cleanly for faster pages and lighter asset folders.",
    category: "Image",
    categoryLabel: "Image Optimization",
    href: "/tools/image-compressor",
    icon: "image-compress",
    formats: ["JPG", "PNG", "WebP"],
    keywords: ["image", "compress", "jpg", "png", "webp", "photo", "optimize"],
    badgeColor: "#614035",
  },
  {
    id: "image-resizer",
    index: "04",
    name: "Image Resizer",
    shortTitle: "Resize Image",
    description:
      "Scale images to exact pixel dimensions or lock aspect ratios without stretching or clutter.",
    category: "Image",
    categoryLabel: "Image Optimization",
    href: "/tools/image-resizer",
    icon: "image-resize",
    formats: ["JPG", "PNG", "WebP"],
    keywords: ["image", "resize", "dimensions", "width", "height", "crop", "scale"],
    badgeColor: "#5F778A",
  },
  {
    id: "word-counter",
    index: "05",
    name: "Word Counter",
    shortTitle: "Word Counter",
    description:
      "Inspect word count, character limits, paragraphs, and estimated reading time in one distraction-free view.",
    category: "Text",
    categoryLabel: "Text Analysis",
    href: "/tools/word-counter",
    icon: "word-count",
    formats: ["Text", "Markdown"],
    keywords: ["word", "counter", "character", "text", "reading time", "writing", "essay"],
    badgeColor: "#7A5842",
  },
  {
    id: "image-pack", index: "06", name: "Image Pack Studio", shortTitle: "Image Packs",
    description: "Turn a batch into multiple sizes, add a text watermark, and export named images in an organized ZIP. Free beta.",
    category: "Image", categoryLabel: "Image Workflows", href: "/tools/image-pack", icon: "image-pack",
    formats: ["JPG", "PNG", "WebP", "ZIP"], keywords: ["batch", "workflow", "watermark", "brand", "social", "product", "pack", "export"], badgeColor: "#A56041",
  },
  {
    id: "pdf-maker", index: "07", name: "PDF Maker", shortTitle: "Make PDF",
    description: "Arrange photos and scans into a downloadable, multi-page PDF.",
    category: "PDF", categoryLabel: "PDF Utilities", href: "/tools/pdf-maker", icon: "pdf-make",
    formats: ["JPG", "PNG", "WebP", "PDF"], keywords: ["create", "make", "photos", "scan", "images to pdf"], badgeColor: "#614035",
  },
];

export const CATEGORY_GROUPS: CategoryGroup[] = [
  {
    id: "PDF",
    name: "PDF Utilities",
    eyebrow: "Documents",
    description:
      "Prepare contracts, decks, and study packs before sharing without fighting bloated exports.",
    toolNames: ["PDF Maker", "PDF Compressor", "PDF Merger"],
  },
  {
    id: "Image",
    name: "Image Optimization",
    eyebrow: "Visual Assets",
    description:
      "Adjust dimensions and lighten asset payloads cleanly for web publishing and daily workflows.",
    toolNames: ["Image Compressor", "Image Resizer", "Image Pack Studio"],
  },
  {
    id: "Text",
    name: "Text Analysis",
    eyebrow: "Writing",
    description:
      "Check length, structure, and reading cadence in a calm writing surface free of noise.",
    toolNames: ["Word Counter"],
  },
];

export const WHY_PILLARS: WhyPillar[] = [
  {
    index: "01",
    title: "Built around one clear action",
    description:
      "Every ToolNest page strips away sidebars, floating banners, and cluttered menus so you finish a task in seconds.",
  },
  {
    index: "02",
    title: "Consistent across every utility",
    description:
      "Whether you are compressing a PDF, resizing images, or counting words, controls, shortcuts, and surfaces stay familiar.",
  },
  {
    index: "03",
    title: "Calm typography and honest hierarchy",
    description:
      "Warm cream paper surfaces and deep charcoal contrast reduce visual fatigue when you switch between documents and browser tabs.",
  },
  {
    index: "04",
    title: "Start immediately, save when ready",
    description:
      "Open any core utility directly without forced onboarding, or use an account later to keep presets organized in your dashboard.",
  },
];

export const FAQS: FaqItem[] = [
  {
    question: "Do I need an account to use ToolNest?",
    answer:
      "No. You can open and browse every core utility right away. Creating an account is optional and intended for saving presets and accessing your workspace dashboard.",
  },
  {
    question: "Which tools can I use today?",
    answer:
      "The core tools are PDF Maker, PDF Compressor, PDF Merger, Image Compressor, Image Resizer, and Word Counter. Image Pack Studio is also available in free beta for multiple sizes, text watermarks, and organized ZIP exports.",
  },
  {
    question: "Why keep all utilities inside one unified interface?",
    answer:
      "Most single-purpose tool sites feel disjointed and crowded with popups. ToolNest brings file and text utilities into a single calm system with consistent controls.",
  },
  {
    question: "How does search work on the homepage?",
    answer:
      "Typing in the hero search bar filters tools in real time by name, category, file format, or keyword, and offers direct quick-jump links to any matching tool.",
  },
  {
    question: "What is the difference between Free and Pro plans?",
    answer:
      "All core tools, account presets, and workspace activity history are free today. Image Pack Studio is in free beta. Pro Workspace unlocks synced image-pack recipes, shared logo brand kits, and team access via Razorpay.",
  },
];

export function filterTools(query: string, category: ToolCategory | "All"): ToolItem[] {
  const normalized = query.trim().toLowerCase();

  return TOOLS.filter((tool) => {
    const matchesCategory = category === "All" || tool.category === category;
    if (!matchesCategory) {
      return false;
    }

    if (!normalized) {
      return true;
    }

    const haystack = [
      tool.name,
      tool.shortTitle,
      tool.description,
      tool.category,
      tool.categoryLabel,
      ...tool.formats,
      ...tool.keywords,
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(normalized);
  });
}
