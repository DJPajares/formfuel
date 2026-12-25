import { PROFILE_LIMITS } from "@formfuel/shared";
import { useState } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { useAccount } from "../lib/account";
import { useChangeMe } from "../lib/me";
import { Button } from "./button";
import { Field, FieldError } from "./field";
import { Section } from "./section";
import { Sheet, SheetBody } from "./sheet";

/** Changes the one name coaches, clients and invites show for the person. */
export function DisplayNameSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations("DisplayName");
  const { me } = useAccount();
  const change = useChangeMe();
  const initial = me.data?.displayName ?? "";
  const [name, setName] = useState(initial);
  const [step, setStep] = useState<"idle" | "saving" | "failed">("idle");
  const saving = step === "saving";
  const same = !name.trim() || name.trim() === initial;
  const close = () => {
    if (!saving) onClose();
  };

  async function save() {
    if (same || saving) return;
    setStep("saving");
    if (await change({ displayName: name.trim() })) onClose();
    else setStep("failed");
  }

  return (
    <Sheet title={t("label")} description={t("hint")} closeLabel={t("close")} onClose={close}>
      <SheetBody>
        <View className="flex-row">
          <Field
            label={t("label")}
            placeholder={t("placeholder")}
            value={name}
            maxLength={PROFILE_LIMITS.displayNameMax}
            autoCapitalize="words"
            autoComplete="name"
            returnKeyType="done"
            onChangeText={setName}
            onSubmitEditing={() => void save()}
          />
        </View>
      </SheetBody>
      {step === "failed" && <FieldError>{t("saveFailed")}</FieldError>}
      <View className="flex-row gap-3">
        <Button variant="outline" label={t("cancel")} disabled={saving} onPress={close} />
        <Button
          label={t(saving ? "saving" : "save")}
          disabled={same || saving}
          onPress={() => void save()}
        />
      </View>
    </Sheet>
  );
}

/** Asks someone without a name to add one, so their coach or clients see who they are. */
export function NamePrompt() {
  const t = useTranslations("DisplayName");
  const { me } = useAccount();
  const [open, setOpen] = useState(false);
  if (!me.data || (me.data.displayName.trim() && !open)) return null;
  return (
    <Section title={t("promptTitle")} body={t("hint")}>
      <View className="flex-row">
        <Button variant="secondary" label={t("promptTitle")} onPress={() => setOpen(true)} />
      </View>
      {open && <DisplayNameSheet onClose={() => setOpen(false)} />}
    </Section>
  );
}
