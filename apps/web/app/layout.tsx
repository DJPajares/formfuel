import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { MeProvider } from "@/components/me-provider";
import { MotionProvider } from "@/components/motion-provider";
import { ThemeSync } from "@/components/theme-sync";
import { PwaProvider } from "@/components/pwa-provider";
import { Toaster } from "@/components/ui/sonner";
import { locale } from "@/i18n/request";
import { THEME_SCRIPT } from "@/lib/theme-script";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("App");
  return {
    title: t("name"),
    description: t("tagline"),
    applicationName: t("name"),
    appleWebApp: { capable: true, title: t("name"), statusBarStyle: "black-translucent" },
  };
}

// Dark first; by default the light theme follows the system setting, and a choice saved on the
// device overrides it (PRD §4.1, lib/theme.ts). The colors match `--background` in globals.css.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2eee3" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1120" },
  ],
  colorScheme: "dark light",
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme script sets data-theme before the first paint, so <html> differs from the server.
    <html
      lang={locale}
      data-theme="dark"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* oxlint-disable-next-line react/no-danger -- a fixed script from lib/theme-script.ts, no user input */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="bg-background text-foreground flex min-h-full flex-col">
        <ThemeSync />
        <NextIntlClientProvider>
          <MotionProvider>
            <PwaProvider>
              <MeProvider>{children}</MeProvider>
              <Toaster position="top-center" />
            </PwaProvider>
          </MotionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
