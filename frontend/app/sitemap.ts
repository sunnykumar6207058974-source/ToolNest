import type { MetadataRoute } from "next";
import { resolveSiteUrl } from "@/lib/site";

const siteUrl = resolveSiteUrl();

const PUBLIC_ROUTES = [
  { path: "/tools/pdf-maker", priority: 0.9, changeFrequency: "weekly" as const },
  { path: "/workflows", priority: 0.8, changeFrequency: "monthly" as const },
  { path: "/privacy", priority: 0.4, changeFrequency: "monthly" as const },
  { path: "/tools/image-pack", priority: 0.9, changeFrequency: "weekly" as const },
  { path: "/", priority: 1.0, changeFrequency: "weekly" as const },
  { path: "/tools", priority: 0.9, changeFrequency: "weekly" as const },
  { path: "/pricing", priority: 0.7, changeFrequency: "monthly" as const },
  {
    path: "/tools/pdf-merger",
    priority: 0.9,
    changeFrequency: "weekly" as const,
  },
  {
    path: "/tools/pdf-compressor",
    priority: 0.9,
    changeFrequency: "weekly" as const,
  },
  {
    path: "/tools/image-compressor",
    priority: 0.9,
    changeFrequency: "weekly" as const,
  },
  {
    path: "/tools/image-resizer",
    priority: 0.9,
    changeFrequency: "weekly" as const,
  },
  {
    path: "/tools/word-counter",
    priority: 0.9,
    changeFrequency: "weekly" as const,
  },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return PUBLIC_ROUTES.map((route) => ({
    url: `${siteUrl}${route.path}`,
    lastModified,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
