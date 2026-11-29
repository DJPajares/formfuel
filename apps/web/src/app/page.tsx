import { toDisplayLoad } from "@formfuel/shared";
import { ApiStatus } from "@/components/api-status";
import { Button } from "@/components/ui/button";

// Scaffold placeholder. Real screens, the app shell (#10) and i18n catalogs (#9) replace this.
export default function Home() {
  const sampleLoad = toDisplayLoad(62.3, "kg");

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-12 md:max-w-2xl">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">FormFuel</h1>
        <p className="text-muted-foreground">
          Plans your clients can follow mid-set. Adherence you can trust.
        </p>
      </div>
      <p className="text-muted-foreground text-sm">
        Shared package check: 62.3 kg displays as{" "}
        <span className="text-foreground font-medium tabular-nums">{sampleLoad} kg</span>.
      </p>
      <ApiStatus />
      <Button size="lg" className="w-full md:w-auto" disabled>
        Coming soon
      </Button>
    </main>
  );
}
