import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { FreshOnReturn } from "@/components/fresh-on-return";
import { ForgotPasswordForm } from "@/components/forgot-password-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ForgotPassword");
  return { title: t("title") };
}

export default async function ForgotPasswordPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 pt-[max(3rem,env(safe-area-inset-top))] pb-12">
      <FreshOnReturn>
        <ForgotPasswordForm />
      </FreshOnReturn>
    </main>
  );
}
