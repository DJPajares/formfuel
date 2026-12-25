import {
  closeMatch,
  EQUIPMENT,
  type Equipment,
  EXERCISE_CATEGORIES,
  EXERCISE_LIMITS,
  type ExerciseCategory,
  type ExerciseOption,
  isEquipment,
  isExerciseCategory,
  isMuscle,
  MUSCLES,
  parseExerciseVideo,
} from "@formfuel/shared";
import { type ReactNode, useRef, useState } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { createExercise, updateExercise } from "../../lib/exercises";
import { Button } from "../button";
import { Chips, MultiChips } from "../chips";
import { Field, FieldError } from "../field";
import { MuscleFigure } from "../muscle-figure";
import { Sheet, SheetBody } from "../sheet";
import { CueFields } from "./cue-fields";
import { useExerciseWords } from "./words";

/** Makes one of the coach's own exercises, or changes it (PRD §7.1). */
export function ExerciseForm({
  exercise = null,
  initialName = "",
  options,
  saveLabel,
  onUse,
  onSaved,
  onClose,
}: {
  /** The one to change, or null for a new one. */
  exercise?: ExerciseOption | null;
  initialName?: string;
  options: readonly ExerciseOption[];
  saveLabel: string;
  /** Picks one they already have instead of making a new one. */
  onUse?: (exercise: ExerciseOption) => void;
  onSaved: (exercise: ExerciseOption) => void;
  onClose: () => void;
}) {
  const t = useTranslations("ExerciseForm");
  const tEditor = useTranslations("Editor");
  const words = useExerciseWords();
  const { account } = useAccount();
  const [name, setName] = useState(exercise?.name ?? initialName);
  const [category, setCategory] = useState<ExerciseCategory>(
    exercise && isExerciseCategory(exercise.category) ? exercise.category : "strength",
  );
  const [equipment, setEquipment] = useState<Equipment | undefined>(
    exercise && isEquipment(exercise.equipment) ? exercise.equipment : undefined,
  );
  const [primary, setPrimary] = useState(exercise?.primaryMuscles.filter(isMuscle) ?? []);
  const [secondary, setSecondary] = useState(
    exercise?.secondaryMuscles.length ? exercise.secondaryMuscles.filter(isMuscle) : null,
  );
  const [cues, setCues] = useState(exercise?.defaultCues ?? []);
  const [typedCue, setTypedCue] = useState("");
  const [videoUrl, setVideoUrl] = useState(exercise?.videoUrl ?? "");
  const [helping, setHelping] = useState(cues.length > 0 || videoUrl !== "");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"failed" | "gone" | null>(null);
  /** What there was before the first try, once one failed. */
  const before = useRef<ReadonlySet<string> | null>(null);

  const similar = onUse && closeMatch(name, options);
  const badVideo = videoUrl.trim() !== "" && parseExerciseVideo(videoUrl) === null;
  const invalid = checked && (!name.trim() || !equipment || primary.length === 0 || badVideo);
  const muscles = MUSCLES.map((value) => ({ value, label: words.muscle(value) }));

  async function save() {
    setChecked(true);
    const trimmed = name.trim();
    if (!trimmed || !equipment || primary.length === 0 || badVideo || busy) return;
    setBusy(true);
    setFailed(null);
    const known = new Set(options.map(({ id }) => id));
    const json = {
      name: trimmed,
      category,
      equipment,
      primaryMuscles: primary,
      secondaryMuscles: secondary ?? [],
      // One typed but not added counts too, when there is room.
      defaultCues: [...cues, typedCue]
        .map((cue) => cue.trim())
        .filter(Boolean)
        .slice(0, EXERCISE_LIMITS.cues),
      videoUrl: videoUrl.trim() || null,
    };
    try {
      const saved = exercise
        ? await updateExercise(account.id, exercise.id, json)
        : await createExercise(account.id, json, before.current);
      if (saved !== "gone") return onSaved(saved);
      setFailed("gone");
    } catch {
      before.current ??= known;
      setFailed("failed");
    }
    setBusy(false);
  }

  return (
    <Sheet
      title={t(exercise ? "editTitle" : "title")}
      description={t("body")}
      closeLabel={t("close")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <SheetBody>
        {primary.length > 0 && (
          <View className="h-36 w-48 self-center overflow-hidden rounded-xl bg-background">
            <MuscleFigure primary={primary} secondary={secondary ?? []} />
          </View>
        )}
        <View className="flex-row">
          <Field
            label={t("name")}
            value={name}
            maxLength={EXERCISE_LIMITS.name}
            returnKeyType="done"
            invalid={checked && !name.trim()}
            onChangeText={setName}
          />
        </View>
        {checked && !name.trim() && <FieldError>{t("nameRequired")}</FieldError>}
        {similar && (
          <View className="flex-row">
            <Button
              variant="outline"
              label={t("useInstead", { name: similar.name })}
              disabled={busy}
              onPress={() => onUse?.(similar)}
            />
          </View>
        )}
        <Group title={t("category")}>
          <Chips
            label={t("category")}
            options={EXERCISE_CATEGORIES.map((value) => ({ value, label: words.category(value) }))}
            value={category}
            onChange={setCategory}
          />
        </Group>
        <Group title={t("equipment")} error={checked && !equipment ? t("equipmentRequired") : null}>
          <Chips
            label={t("equipment")}
            options={EQUIPMENT.map((value) => ({ value, label: words.equipment(value) }))}
            value={equipment}
            onChange={setEquipment}
          />
        </Group>
        <Group
          title={t("primary")}
          error={checked && primary.length === 0 ? t("primaryRequired") : null}
        >
          <MultiChips
            label={t("primary")}
            options={muscles}
            values={primary}
            onChange={(next) => {
              setPrimary(next);
              setSecondary((last) => last && last.filter((muscle) => !next.includes(muscle)));
            }}
          />
        </Group>
        {secondary === null ? (
          <View className="flex-row">
            <Button variant="ghost" label={t("addSecondary")} onPress={() => setSecondary([])} />
          </View>
        ) : (
          <Group title={t("secondary")}>
            <MultiChips
              label={t("secondary")}
              options={muscles.filter(({ value }) => !primary.includes(value))}
              values={secondary}
              onChange={setSecondary}
            />
          </Group>
        )}
        {helping ? (
          <>
            <Group title={tEditor("cues")}>
              <CueFields
                cues={cues}
                onChange={setCues}
                typed={typedCue}
                onType={setTypedCue}
                max={EXERCISE_LIMITS.cues}
                maxLength={EXERCISE_LIMITS.cue}
              />
            </Group>
            <View className="flex-row pt-1">
              <Field
                label={t("video")}
                value={videoUrl}
                maxLength={EXERCISE_LIMITS.videoUrl}
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
                invalid={checked && badVideo}
                onChangeText={setVideoUrl}
              />
            </View>
            {checked && badVideo ? (
              <FieldError>{t("videoHint")}</FieldError>
            ) : (
              <Text className="text-sm text-muted-foreground">{t("videoHint")}</Text>
            )}
          </>
        ) : (
          <View className="flex-row">
            <Button variant="ghost" label={t("addHelp")} onPress={() => setHelping(true)} />
          </View>
        )}
      </SheetBody>
      {failed && <FieldError>{t(failed)}</FieldError>}
      {/* The field itself may be scrolled out of view. */}
      {invalid && <FieldError>{t("checkFields")}</FieldError>}
      <View className="flex-row">
        <Button
          large
          label={busy ? t("saving") : saveLabel}
          disabled={busy}
          onPress={() => void save()}
        />
      </View>
    </Sheet>
  );
}

function Group({
  title,
  error,
  children,
}: {
  title: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <View className="gap-2 pt-1">
      <Text accessibilityRole="header" className="text-sm font-medium text-foreground">
        {title}
      </Text>
      {error && <FieldError>{error}</FieldError>}
      {children}
    </View>
  );
}
