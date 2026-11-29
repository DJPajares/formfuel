import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { InviteAccept } from "@/components/invite-accept";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AcceptInvite");
  return { title: t("title") };
}

/** `/invite#<token>`: what the coach will see, then sign in and accept (PRD §14). */
export default function InvitePage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-12 md:max-w-xl">
      <InviteAccept />
    </main>
  );
}
