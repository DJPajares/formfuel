import type { MetadataRoute } from "next";
import { getTranslations } from "next-intl/server";
import { locale } from "@/i18n/request";

// Bump when the icon files change. A new URL makes browsers, the service worker's image cache and
// Android's installed app fetch the new icons instead of reusing the cached ones.
const ICON_VERSION = "2";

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
    icons: [
      {
        src: `/icons/icon-192.png?v=${ICON_VERSION}`,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `/icons/icon-512.png?v=${ICON_VERSION}`,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `/icons/icon-maskable-512.png?v=${ICON_VERSION}`,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
