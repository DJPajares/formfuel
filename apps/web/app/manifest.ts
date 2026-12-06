import type { MetadataRoute } from "next";
import { getTranslations } from "next-intl/server";
import { locale } from "@/i18n/request";

// Web app manifest: makes FormFuel installable (PRD §1.5, issue #6).
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const t = await getTranslations({ locale, namespace: "App" });
  return {
    name: t("name"),
    short_name: t("name"),
    description: t("tagline"),
    lang: locale,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0b1120",
    theme_color: "#0b1120",
    // Versioned file names: installed apps only refresh their icon when the icon URLs change.
    // Bump the version whenever the icons change.
    icons: [
      { src: "/icons/icon-192.v2.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.v2.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.v2.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
