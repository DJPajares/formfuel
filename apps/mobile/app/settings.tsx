import { type LoadUnit, toDisplayLoad } from "@formfuel/shared";
import { router } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "../components/button";
import { Choices } from "../components/choices";
import { DeleteAccountSheet } from "../components/delete-account";
import { FieldError } from "../components/field";
import { Screen } from "../components/screen";
import { Section } from "../components/section";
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
      <View className="flex-row items-center gap-2">
        <IconButton
          icon={ChevronLeft}
          label={t("back")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))}
        />
        <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
      </View>
      {view === "coach" && <SoloSection />}
      <UnitsSection />
      <ThemeSection />
      <AccountSection />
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
    <Section title={t("title")}>
      <Choices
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
    </Section>
  );
}

function ThemeSection() {
  const t = useTranslations("ThemeSection");
  const [theme, setTheme] = useTheme();
  return (
    <Section title={t("title")}>
      <Choices
        label={t("title")}
        options={THEMES.map((value) => ({ value, label: t(value) }))}
        value={theme}
        onChange={setTheme}
      />
      <Text className="text-sm text-muted-foreground">{t("hint")}</Text>
    </Section>
  );
}

function AccountSection() {
  const t = useTranslations("Account");
  const tDelete = useTranslations("DeleteAccount");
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
    <Section title={t("heading")}>
      <View accessible className="gap-0.5">
        <Text className="text-base font-medium text-card-foreground">{account.email}</Text>
        {provider && (
          <Text className="text-sm text-muted-foreground">{t("signInMethod", { provider })}</Text>
        )}
      </View>
      {step === "failed" && <FieldError>{t("signOutFailed")}</FieldError>}
      <View className="gap-3 md:flex-row">
        <View className="flex-row md:flex-1">
          <Button
            variant="secondary"
            label={t(step === "signingOut" ? "signingOut" : "signOut")}
            disabled={step === "signingOut"}
            onPress={() => void leave()}
          />
        </View>
        <View className="flex-row md:flex-1">
          <Button variant="danger" label={tDelete("open")} onPress={() => setDeleting(true)} />
        </View>
      </View>
      {deleting && <DeleteAccountSheet onClose={() => setDeleting(false)} />}
    </Section>
  );
}
