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
