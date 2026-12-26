import {
  COACH_PROFILE_LIMITS as LIMITS,
  COACHING_FORMATS,
  type CoachingFormat,
} from "@formfuel/shared";
import Plus from "lucide-react-native/icons/plus";
import X from "lucide-react-native/icons/x";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { Text, TextInput } from "./text";
import { useTranslations } from "use-intl";
import { Press } from "./press";
import type { CoachProfile } from "../lib/coaches";
import { Button, IconButton } from "./button";
import { Choices } from "./choices";
import { useColors } from "./colors";
import { Field, FieldError, INPUT } from "./field";
import { Sheet, SheetBody } from "./sheet";

export type CoachProfilePart = "intro" | "about" | "specialties" | "how";
type EditorProps = {
  profile: CoachProfile;
  /** False when it couldn't be saved. */
  save: (change: Partial<CoachProfile>) => Promise<boolean>;
  onClose: () => void;
};

/** Changes one part of the coach's profile. */
export function CoachProfileEditor({ part, ...props }: EditorProps & { part: CoachProfilePart }) {
  if (part === "intro") return <IntroEditor {...props} />;
  if (part === "about") return <AboutEditor {...props} />;
  if (part === "specialties") return <SpecialtiesEditor {...props} />;
  return <HowEditor {...props} />;
}

function EditorSheet({
  title,
  change,
  save,
  onClose,
  children,
}: {
  title: string;
  /** What to save, or null while something can't be saved as it is. */
  change: Partial<CoachProfile> | null;
  save: EditorProps["save"];
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("CoachProfile");
  const [step, setStep] = useState<"idle" | "saving" | "failed">("idle");
  const saving = step === "saving";
  const close = () => {
    if (!saving) onClose();
  };

  async function submit() {
    if (!change || saving) return;
    setStep("saving");
    if (await save(change)) onClose();
    else setStep("failed");
  }

  return (
    <Sheet title={title} closeLabel={t("close")} onClose={close}>
      <SheetBody>{children}</SheetBody>
      {step === "failed" && <FieldError>{t("saveFailed")}</FieldError>}
      <View className="flex-row gap-3">
        <Button variant="outline" label={t("cancel")} disabled={saving} onPress={close} />
        <Button
          label={t(saving ? "saving" : "save")}
          disabled={!change || saving}
          onPress={() => void submit()}
        />
      </View>
    </Sheet>
  );
}

function IntroEditor({ profile, save, onClose }: EditorProps) {
  const t = useTranslations("CoachProfile");
  const [headline, setHeadline] = useState(profile.headline ?? "");
  const [location, setLocation] = useState(profile.location ?? "");
  const [format, setFormat] = useState<CoachingFormat | null>(profile.format);
  return (
    <EditorSheet
      title={t("editIntro")}
      change={{ headline, location, format }}
      save={save}
      onClose={onClose}
    >
      <View className="flex-row">
        <Field
          label={t("headline")}
          placeholder={t("headlinePlaceholder")}
          value={headline}
          maxLength={LIMITS.headlineMax}
          onChangeText={setHeadline}
        />
      </View>
      <View className="flex-row">
        <Field
          label={t("location")}
          placeholder={t("locationPlaceholder")}
          value={location}
          maxLength={LIMITS.locationMax}
          onChangeText={setLocation}
        />
      </View>
      <View className="gap-2">
        <Text className="text-sm font-medium text-foreground">{t("format")}</Text>
        <Choices
          label={t("format")}
          options={COACHING_FORMATS.map((value) => ({
            value,
            label: t("formatOption", { format: value }),
          }))}
          value={format}
          // Tapping the chosen one takes it off again: a coach may leave this out.
          onChange={(next) => setFormat(next === format ? null : next)}
        />
      </View>
    </EditorSheet>
  );
}

function AboutEditor({ profile, save, onClose }: EditorProps) {
  const t = useTranslations("CoachProfile");
  const [bio, setBio] = useState(profile.bio ?? "");
  return (
    <EditorSheet title={t("about")} change={{ bio }} save={save} onClose={onClose}>
      <TextInput
        accessibilityLabel={t("about")}
        placeholder={t("bioPlaceholder")}
        value={bio}
        maxLength={LIMITS.bioMax}
        multiline
        textAlignVertical="top"
        onChangeText={setBio}
        className={`${INPUT} max-h-60 min-h-32 py-3`}
      />
      <Text className="text-right text-sm text-muted-foreground">
        {t("count", { count: bio.length, max: LIMITS.bioMax })}
      </Text>
    </EditorSheet>
  );
}

/** Ideas offered when adding specialties; the coach can type their own too. */
const IDEAS = [
  "strength",
  "muscle",
  "fatLoss",
  "beginners",
  "powerlifting",
  "mobility",
  "nutrition",
  "older",
] as const;

function SpecialtiesEditor({ profile, save, onClose }: EditorProps) {
  const t = useTranslations("CoachProfile");
  const colors = useColors();
  const [list, setList] = useState(profile.specialties);
  const [typed, setTyped] = useState("");
  const full = list.length >= LIMITS.specialtiesMax;
  const withItem = (item: string) => {
    const clean = item.trim();
    const known = list.some((other) => other.toLowerCase() === clean.toLowerCase());
    return !clean || known || full ? list : [...list, clean];
  };
  const add = (item: string) => {
    setList(withItem(item));
    setTyped("");
  };
  const ideas = IDEAS.map((key) => t(`idea.${key}`)).filter((idea) => withItem(idea) !== list);

  return (
    <EditorSheet
      title={t("specialties")}
      // One that is typed but not added yet counts too.
      change={{ specialties: withItem(typed) }}
      save={save}
      onClose={onClose}
    >
      {list.length > 0 && (
        <View className="flex-row flex-wrap gap-2">
          {list.map((item) => (
            <Press
              key={item}
              accessibilityRole="button"
              accessibilityLabel={t("remove", { item })}
              onPress={() => setList(list.filter((other) => other !== item))}
              className="min-h-12 flex-row items-center gap-2 rounded-full bg-primary/15 px-4 active:opacity-80"
            >
              <Text className="shrink text-base font-medium text-primary">{item}</Text>
              <X size={18} color={colors.primary} style={{ flexShrink: 0 }} />
            </Press>
          ))}
        </View>
      )}
      {full ? (
        <Text className="text-sm text-muted-foreground">{t("specialtiesFull")}</Text>
      ) : (
        <>
          <View className="flex-row items-end gap-2">
            <Field
              label={t("addSpecialty")}
              placeholder={t("specialtyPlaceholder")}
              value={typed}
              maxLength={LIMITS.specialtyMax}
              returnKeyType="done"
              submitBehavior="submit"
              onChangeText={setTyped}
              onSubmitEditing={() => add(typed)}
            />
            <IconButton icon={Plus} label={t("add")} onPress={() => add(typed)} />
          </View>
          {ideas.length > 0 && (
            <View className="gap-2">
              <Text className="text-sm text-muted-foreground">{t("ideas")}</Text>
              <View className="flex-row flex-wrap gap-2">
                {ideas.map((idea) => (
                  <Press
                    key={idea}
                    accessibilityRole="button"
                    onPress={() => add(idea)}
                    className="min-h-12 flex-row items-center gap-2 rounded-full border border-border px-4 active:opacity-80"
                  >
                    <Plus size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
                    <Text className="shrink text-base text-foreground">{idea}</Text>
                  </Press>
                ))}
              </View>
            </View>
          )}
        </>
      )}
    </EditorSheet>
  );
}

function HowEditor({ profile, save, onClose }: EditorProps) {
  const t = useTranslations("CoachProfile");
  const [years, setYears] = useState(profile.experienceYears?.toString() ?? "");
  const [checkIns, setCheckIns] = useState(profile.checkIns ?? "");
  const [languages, setLanguages] = useState(profile.languages ?? "");
  const [certifications, setCertifications] = useState(profile.certifications ?? "");
  const experienceYears = years ? Number(years) : null;
  const valid = (experienceYears ?? 0) <= LIMITS.experienceYearsMax;
  const fields = [
    ["checkIns", checkIns, setCheckIns, LIMITS.checkInsMax],
    ["languages", languages, setLanguages, LIMITS.languagesMax],
    ["certifications", certifications, setCertifications, LIMITS.certificationsMax],
  ] as const;

  return (
    <EditorSheet
      title={t("how")}
      change={valid ? { experienceYears, checkIns, languages, certifications } : null}
      save={save}
      onClose={onClose}
    >
      <View className="flex-row">
        <Field
          label={t("experienceYears")}
          value={years}
          invalid={!valid}
          keyboardType="number-pad"
          onChangeText={(text) => setYears(text.replaceAll(/\D/g, "").slice(0, 2))}
        />
      </View>
      {!valid && <FieldError>{t("yearsInvalid", { max: LIMITS.experienceYearsMax })}</FieldError>}
      {fields.map(([key, value, set, max]) => (
        <View key={key} className="flex-row">
          <Field
            label={t(key)}
            placeholder={t(`${key}Placeholder`)}
            value={value}
            maxLength={max}
            onChangeText={set}
          />
        </View>
      ))}
    </EditorSheet>
  );
}
