import { getTranslations } from "next-intl/server";
import { BrandMark } from "@/components/brand-mark";
import { HomeGate } from "@/components/home-gate";

export default async function Home() {
  const tApp = await getTranslations("App");
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-12 md:max-w-2xl">
      <div className="flex flex-col gap-2">
        <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight md:text-4xl">
          <BrandMark className="h-8 md:h-10" />
          {tApp("name")}
        </h1>
        <p className="text-muted-foreground">{tApp("tagline")}</p>
      </div>
      <HomeGate />
    </main>
  );
}
