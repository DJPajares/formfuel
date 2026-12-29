import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ConnectCoach } from "@/components/connect-coach";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Welcome");
  return { title: t("title") };
}

export default async function WelcomePage() {
  const t = await getTranslations("Welcome");
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 pt-[max(3rem,env(safe-area-inset-top))] pb-12 md:max-w-2xl">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <ConnectCoach />
    </main>
  );
}
