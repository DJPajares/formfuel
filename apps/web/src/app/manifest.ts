import type { MetadataRoute } from "next";

// Web app manifest: makes FormFuel installable (PRD §1.5, issue #6).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FormFuel",
    short_name: "FormFuel",
    description: "Plans your clients can follow mid-set. Adherence you can trust.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
