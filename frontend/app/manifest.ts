import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ToolNest",
    short_name: "ToolNest",
    description: "Create and merge PDFs, resize photos, and work with text in your browser.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F2ECE0",
    theme_color: "#F2ECE0",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
