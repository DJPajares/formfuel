import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { FreshOnReturn } from "@/components/fresh-on-return";
import { SignInForm } from "@/components/sign-in-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SignIn");
  return { title: t("title") };
}

export default async function SignInPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 pt-[max(3rem,env(safe-area-inset-top))] pb-12">
      <FreshOnReturn>
        <SignInForm />
      </FreshOnReturn>
    </main>
  );
}
