import { getTranslations } from "next-intl/server";
import { AccountSection } from "@/components/account-section";
import { PageHeader } from "@/components/app-shell";
import { CoachPlanSection } from "@/components/coach-plan-section";
import { GymsSection } from "@/components/gyms-section";
import { SoloSection } from "@/components/solo-section";
import { ThemeSection } from "@/components/theme-section";
import { UnitsSection } from "@/components/units-section";

/**
 * Settings only, the same in both views: opened from the avatar menu. Who you are lives on
 * Profile. Solo mode is offered from the coach view, which builds its plans; where you train
 * from the client view, which trains.
 */
export async function SettingsPage({ view }: { view: "client" | "coach" }) {
  const t = await getTranslations("Settings");
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="flex max-w-2xl flex-col gap-6">
        {view === "coach" && <CoachPlanSection />}
        {view === "coach" && <SoloSection />}
        {view === "client" && <GymsSection />}
        <UnitsSection />
        <ThemeSection />
        <AccountSection />
      </div>
    </>
  );
}
