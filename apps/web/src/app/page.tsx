import type { ReactNode } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { ApiStatus } from "@/components/api-status";
import { Button } from "@/components/ui/button";
import { formatLoad } from "@/lib/format";

function emphasizeValue(chunks: ReactNode) {
  return <span className="text-foreground font-medium tabular-nums">{chunks}</span>;
}

// Scaffold placeholder. Real screens and the app shell (#10) replace this.
export default async function Home() {
  const [tApp, t, format] = await Promise.all([
    getTranslations("App"),
    getTranslations("Home"),
    getFormatter(),
  ]);
  const storedKg = 62.3;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-12 md:max-w-2xl">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{tApp("name")}</h1>
        <p className="text-muted-foreground">{tApp("tagline")}</p>
      </div>
      <p className="text-muted-foreground text-sm">
        {t.rich("sharedCheck", {
          stored: format.number(storedKg, { style: "unit", unit: "kilogram" }),
          display: formatLoad(format, storedKg, "kg"),
          value: emphasizeValue,
        })}
      </p>
      <ApiStatus />
      <Button size="lg" className="w-full md:w-auto" disabled>
        {t("comingSoon")}
      </Button>
    </main>
  );
}
