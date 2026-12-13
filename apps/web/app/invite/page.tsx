import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BrandMark } from "@/components/brand-mark";
import { InviteAccept } from "@/components/invite-accept";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AcceptInvite");
  return { title: t("title") };
}

/** `/invite#<token>`: what the coach will see, then sign in and accept (PRD §14). */
export default async function InvitePage() {
  const tApp = await getTranslations("App");
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 pt-[max(3rem,env(safe-area-inset-top))] pb-12 md:max-w-xl">
      <p className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <BrandMark className="h-6" />
        {tApp("name")}
      </p>
      <InviteAccept />
    </main>
  );
}
