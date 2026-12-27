import { type LoadUnit, toDisplayLoad } from "@formfuel/shared";
import Mail from "lucide-react-native/icons/mail";
import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { Text } from "../components/text";
import { useTranslations } from "use-intl";
import { useBeside } from "../components/breakpoints";
import { Button } from "../components/button";
import { Segments } from "../components/choices";
import { CoachPlanSection } from "../components/coach-plan";
import { useColors } from "../components/colors";
import { DeleteAccountSheet } from "../components/delete-account";
import { FieldError } from "../components/field";
import { GymsSection } from "../components/gyms-section";
import { GroupLabel, PageTitle } from "../components/page-title";
import { Screen } from "../components/screen";
import { SoloSection } from "../components/solo-section";
import { SpokenText } from "../components/spoken-text";
import { useAccount } from "../lib/account";
import { useChangeMe } from "../lib/me";
import { signInMethod, signOut } from "../lib/supabase";
import { THEMES, useTheme } from "../lib/theme";

const UNITS = ["kg", "lb"] as const satisfies LoadUnit[];
/** The example lift: loads are kept in kilograms and converted only to show them (PRD §5). */
const EXAMPLE_KG = 100;

/** The same in both views. Solo mode is offered from the coach view, which builds its plans. */
export default function SettingsScreen() {
  const t = useTranslations("Settings");
  const { view } = useAccount();
  return (
    <Screen>
      <PageTitle main title={t("title")} />
      <View className="max-w-2xl gap-6">
        {view === "coach" && <CoachPlanSection />}
        {view === "coach" ? <SoloSection /> : <GymsSection />}
        <UnitsSection />
        <ThemeSection />
        <AccountSection />
      </View>
    </Screen>
  );
}

function UnitsSection() {
  const t = useTranslations("UnitPreference");
  const { me } = useAccount();
  const change = useChangeMe();
  /** What was tapped, until the account has it. */
  const [saving, setSaving] = useState<LoadUnit | null>(null);
  const [failed, setFailed] = useState(false);
  if (!me.data) return null;
  const unit = saving ?? me.data.unitPreference;

  async function choose(next: LoadUnit) {
    if (next === unit || saving) return;
    setSaving(next);
    setFailed(false);
    setFailed(!(await change({ unitPreference: next })));
    setSaving(null);
  }

  return (
    <Group title={t("title")}>
      <Segments
        label={t("title")}
        options={UNITS.map((value) => ({ value, label: t(value) }))}
        value={unit}
        onChange={(next) => void choose(next)}
      />
      <SpokenText className="text-base text-foreground">
        {t("example", { value: toDisplayLoad(EXAMPLE_KG, unit), unit })}
      </SpokenText>
      <Text className="text-sm text-muted-foreground">{t("hint")}</Text>
      {failed && <FieldError>{t("saveFailed")}</FieldError>}
    </Group>
  );
}

function ThemeSection() {
  const t = useTranslations("ThemeSection");
  const [theme, setTheme] = useTheme();
  return (
    <Group title={t("title")}>
      <Segments
        label={t("title")}
        options={THEMES.map((value) => ({ value, label: t(value) }))}
        value={theme}
        onChange={setTheme}
      />
      <Text className="text-sm text-muted-foreground">{t("hint")}</Text>
    </Group>
  );
}

function AccountSection() {
  const t = useTranslations("Account");
  const tDelete = useTranslations("DeleteAccount");
  const colors = useColors();
  const beside = useBeside();
  const { account } = useAccount();
  const [provider, setProvider] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "signingOut" | "failed">("idle");
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    void signInMethod().then(setProvider, () => undefined);
  }, []);

  async function leave() {
    setStep("signingOut");
    try {
      // Once signed out, the app leaves this screen.
      await signOut();
    } catch {
      setStep("failed");
    }
  }

  return (
    <View className="gap-2.5">
      <GroupLabel>{t("heading")}</GroupLabel>
      <View
        accessible
        className="min-h-16 flex-row items-center gap-3.5 rounded-4xl bg-card px-4 py-3"
      >
        <View className="size-10 items-center justify-center rounded-xl bg-surface-raised">
          <Mail size={20} color={colors.primary} />
        </View>
        <View className="flex-1">
          <Text className="text-base font-medium text-card-foreground">{account.email}</Text>
          {provider && (
            <Text className="text-base text-muted-foreground md:text-sm">
              {t("signInMethod", { provider })}
            </Text>
          )}
        </View>
      </View>
      {step === "failed" && <FieldError>{t("signOutFailed")}</FieldError>}
      <View className="gap-1 md:flex-row md:gap-3">
        <View className="flex-row">
          <Button
            small
            fit={beside}
            variant="outline"
            label={t(step === "signingOut" ? "signingOut" : "signOut")}
            disabled={step === "signingOut"}
            onPress={() => void leave()}
          />
        </View>
        <View className="flex-row">
          <Button
            small
            fit={beside}
            variant="quietDanger"
            label={tDelete("open")}
            onPress={() => setDeleting(true)}
          />
        </View>
      </View>
      {deleting && <DeleteAccountSheet onClose={() => setDeleting(false)} />}
    </View>
  );
}

/** One setting: its quiet label, then its card. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-2.5">
      <GroupLabel>{title}</GroupLabel>
      <View className="gap-3.5 rounded-4xl bg-card p-4 md:p-5">{children}</View>
    </View>
  );
}
