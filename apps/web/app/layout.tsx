import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { MeProvider } from "@/components/me-provider";
import { MotionProvider } from "@/components/motion-provider";
import { PwaProvider } from "@/components/pwa-provider";
import { Toaster } from "@/components/ui/sonner";
import { locale } from "@/i18n/request";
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

// Dark first; the light theme follows the system setting (PRD §4.1). The colors match the
// `--background` tokens in globals.css.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1120" },
  ],
  colorScheme: "dark light",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="bg-background text-foreground flex min-h-full flex-col">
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
