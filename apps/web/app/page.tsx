import { getTranslations } from "next-intl/server";
import { BrandMark } from "@/components/brand-mark";
import { HomeGate } from "@/components/home-gate";

export default async function Home() {
  const tApp = await getTranslations("App");
  return (
    <main
      id="main"
      tabIndex={-1}
      className="relative flex min-h-dvh w-full flex-1 flex-col items-center justify-center overflow-hidden px-4 pt-[max(3rem,env(safe-area-inset-top))] pb-12 outline-none"
    >
      {/* Subtle athletic aura behind the launch mark using brand tokens only. */}
      <div
        aria-hidden="true"
        className="bg-primary/10 pointer-events-none absolute top-1/2 left-1/2 size-72 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
      />
      <div className="relative z-10 flex w-full max-w-sm flex-col items-center gap-6 text-center md:max-w-md">
        <div className="flex flex-col items-center gap-4">
          <div className="bg-surface border-border/80 flex size-16 items-center justify-center rounded-2xl border shadow-sm">
            <BrandMark className="h-9" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{tApp("name")}</h1>
        </div>
        <HomeGate />
      </div>
    </main>
  );
}
