import {
  durationPresetsFor,
  formatDuration,
  formatRepRange,
  loadBasisOf,
  type LoadUnit,
  nextDropSet,
  nextSameSet,
  patchWorkingSets,
  type PlanExerciseDraft,
  type PlanSetDraft,
  presetsShown,
  REP_PRESETS,
  REST_PRESETS,
  type RestMode,
  RIR_PRESETS,
  switchTrackingMode,
  TRACKING_MODES,
  trackingModeOfDraft,
  withWarmup,
  WORKOUT_LIMITS,
  WORKOUT_SECTIONS,
  type WorkoutSection,
} from "@formfuel/shared";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Link2 from "lucide-react-native/icons/link-2";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import Unlink from "lucide-react-native/icons/unlink";
import X from "lucide-react-native/icons/x";
import { type ReactNode, useState } from "react";
import { Switch, Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { useLastTime } from "../../lib/exercises";
import { Button, IconButton } from "../button";
import { Chips } from "../chips";
import { useColors } from "../colors";
import { INPUT } from "../field";
import { Sheet, SheetBody } from "../sheet";
import { SetCard } from "./set-card";
import { useExerciseWords, useLastTimeWords, usePlanWords } from "./words";

const CUE_MAX = 200;
const REST_MAX = 3600;

type Props = {
  item: PlanExerciseDraft;
  unit: LoadUnit;
  restMode: RestMode;
  /** The section it shows in: the one chosen, else the one worked out from its place. */
  section: WorkoutSection;
  onChange: (next: PlanExerciseDraft) => void;
};

/** One exercise of a workout: its sets, rest, cues and place (PRD §6.1). */
export function ExerciseSheet({
  place,
  clientId,
  nextName,
  linked,
  first,
  last,
  onMove,
  onLink,
  onRemove,
  onClose,
  ...props
}: Props & {
  /** "A1" in a superset, else "2 of 6". */
  place: string;
  /** Whose workout it is, to show what they did last time. */
  clientId: string | null;
  /** The exercise after it, or null for the last. */
  nextName: string | null;
  /** It runs straight into the next one, as a superset. */
  linked: boolean;
  first: boolean;
  last: boolean;
  onMove: (direction: -1 | 1) => void;
  onLink: (linked: boolean) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("Editor");
  const { muscles } = useExerciseWords();
  const { item, restMode, section, onChange } = props;
  const { name, primaryMuscles } = item.exercise;
  const mode = trackingModeOfDraft(item);
  return (
    <Sheet
      title={name}
      description={[place, muscles(primaryMuscles)].filter(Boolean).join(" · ")}
      closeLabel={t("closeExercise")}
      onClose={onClose}
    >
      <SheetBody>
        {clientId && (
          <LastTimeNote clientId={clientId} exerciseId={item.exerciseId} unit={props.unit} />
        )}
        <Sets {...props} />
        {item.sets.length > 0 && <Presets {...props} />}
        {restMode === "none" ? (
          <Part title={t("restHeading")}>
            <Text className="text-base text-muted-foreground">
              {t("restSkipped", { name: nextName ?? "" })}
            </Text>
          </Part>
        ) : (
          <Rest {...props} />
        )}
        <Part title={t("section")}>
          <SectionChips value={section} onChange={(next) => onChange({ ...item, section: next })} />
        </Part>
        <Part title={t("trackBy")}>
          <Chips
            label={t("trackBy")}
            options={TRACKING_MODES.map((value) => ({ value, label: t(`trackBy_${value}`) }))}
            value={mode}
            onChange={(next) => onChange(switchTrackingMode(item, next))}
          />
        </Part>
        <Cues item={item} onChange={onChange} />
      </SheetBody>
      <View className="flex-row items-center gap-1 border-t border-border pt-3">
        <IconButton
          icon={ArrowUp}
          label={t("moveUp", { name })}
          disabled={first}
          onPress={() => onMove(-1)}
        />
        <IconButton
          icon={ArrowDown}
          label={t("moveDown", { name })}
          disabled={last}
          onPress={() => onMove(1)}
        />
        {nextName !== null && (
          <Button
            variant="ghost"
            icon={linked ? Unlink : Link2}
            label={t(linked ? "unlink" : "link")}
            accessibilityLabel={t(linked ? "unlinkLabel" : "linkLabel", { name, next: nextName })}
            onPress={() => onLink(!linked)}
          />
        )}
        <View className="ml-auto">
          <IconButton
            icon={Trash2}
            variant="danger"
            label={t("removeExercise", { name })}
            onPress={onRemove}
          />
        </View>
      </View>
    </Sheet>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-2 pt-2">
      <Text accessibilityRole="header" className="text-sm font-semibold text-foreground">
        {title}
      </Text>
      {children}
    </View>
  );
}

function LastTimeNote({
  clientId,
  exerciseId,
  unit,
}: {
  clientId: string;
  exerciseId: string;
  unit: LoadUnit;
}) {
  const last = useLastTime(clientId, exerciseId);
  const words = useLastTimeWords(unit);
  if (!last || last.sets.length === 0) return null;
  return (
    <Text className="rounded-xl bg-secondary px-4 py-3 text-base text-secondary-foreground">
      {words(last)}
    </Text>
  );
}

function SectionChips({
  value,
  onChange,
}: {
  value: WorkoutSection;
  onChange: (section: WorkoutSection) => void;
}) {
  const t = useTranslations("Editor");
  const tSection = useTranslations("WorkoutSections");
  return (
    <Chips
      label={t("section")}
      options={WORKOUT_SECTIONS.map((section) => ({ value: section, label: tSection(section) }))}
      value={value}
      onChange={onChange}
    />
  );
}

function Sets({ item, unit, onChange }: Props) {
  const t = useTranslations("Editor");
  const mode = trackingModeOfDraft(item);
  const full = item.sets.length >= WORKOUT_LIMITS.sets;
  const setSets = (sets: PlanSetDraft[]) => onChange({ ...item, sets });
  return (
    <View className="gap-2">
      {item.sets.map((set, index) => (
        <SetCard
          key={set.id}
          set={set}
          number={index + 1}
          unit={unit}
          mode={mode}
          loadBasis={loadBasisOf(item.exercise.equipment)}
          onChange={(patch) =>
            setSets(item.sets.map((s) => (s.id === set.id ? { ...s, ...patch } : s)))
          }
          onRemove={() => setSets(item.sets.filter((s) => s.id !== set.id))}
        />
      ))}
      <View className="flex-row">
        <Button
          variant="secondary"
          icon={Plus}
          label={t(item.sets.length === 0 ? "addFirstSet" : "addSet")}
          disabled={full}
          onPress={() => setSets([...item.sets, nextSameSet(item)])}
        />
      </View>
      {mode !== "duration" && (
        <View className="flex-row gap-2">
          <Button
            variant="outline"
            label={t("addWarmup")}
            disabled={full}
            onPress={() => setSets(withWarmup(item).sets)}
          />
          {mode === "reps_load" && (
            <Button
              variant="outline"
              label={t("addDrop")}
              disabled={full}
              onPress={() => setSets([...item.sets, nextDropSet(item)])}
            />
          )}
        </View>
      )}
    </View>
  );
}

/** One tap that changes every working set. */
function Presets({ item, onChange }: Props) {
  const t = useTranslations("Editor");
  const mode = trackingModeOfDraft(item);
  const shown = presetsShown(item);
  if (mode === "duration") {
    return (
      <Part title={t("timeEverySet")}>
        <Chips
          label={t("timeEverySet")}
          options={durationPresetsFor(item.exercise).map((value) => ({
            value,
            label: formatDuration(value),
          }))}
          value={shown.duration}
          onChange={(targetDurationSeconds) =>
            onChange({ ...item, sets: item.sets.map((s) => ({ ...s, targetDurationSeconds })) })
          }
        />
      </Part>
    );
  }
  return (
    <>
      <Part title={t("repsEverySet")}>
        <Chips
          label={t("repsEverySet")}
          options={REP_PRESETS.map(([lo, hi]) => ({
            value: `${lo}-${hi}`,
            label: formatRepRange(lo, hi),
          }))}
          value={shown.reps?.join("-")}
          onChange={(value) => {
            const [repMin, repMax] = REP_PRESETS.find((preset) => preset.join("-") === value)!;
            onChange(patchWorkingSets(item, { repMin, repMax }));
          }}
        />
      </Part>
      {mode === "reps_load" && item.sets.some((s) => s.setType === "working") && (
        <Part title={t("rirEverySet")}>
          <Chips
            label={t("rirEverySet")}
            options={RIR_PRESETS.map((value) => ({
              value,
              label: String(value),
              accessibilityLabel: t("rirOption", { rir: value }),
            }))}
            value={shown.rir}
            // The one that is on turns off: no target.
            onChange={(value) =>
              onChange(patchWorkingSets(item, { targetRir: value === shown.rir ? null : value }))
            }
          />
        </Part>
      )}
    </>
  );
}

/** Rest after each set or round: the usual times, or one of the coach's own. */
export function RestChoice({
  title,
  value,
  compact = false,
  onChange,
}: {
  title: string;
  value: number;
  /** Only the usual times. */
  compact?: boolean;
  onChange: (seconds: number) => void;
}) {
  const t = useTranslations("Editor");
  const { rest } = usePlanWords();
  const preset = REST_PRESETS.find((seconds) => seconds === value);
  const [text, setText] = useState<string | null>(null);
  return (
    <Part title={title}>
      <Chips
        label={title}
        options={REST_PRESETS.map((seconds) => ({ value: seconds, label: rest(seconds) }))}
        value={preset}
        onChange={(seconds) => {
          setText(null);
          onChange(seconds);
        }}
      />
      {!compact && (
        <TextInput
          accessibilityLabel={t("restOther")}
          placeholder={t("restOther")}
          keyboardType="number-pad"
          returnKeyType="done"
          maxLength={4}
          // A preset shows as its chip; this holds only a time of the coach's own.
          value={text ?? (preset === undefined ? String(value) : "")}
          onChangeText={(raw) => {
            setText(raw);
            const seconds = Number.parseInt(raw, 10);
            if (seconds >= 0) onChange(Math.min(REST_MAX, seconds));
          }}
          onBlur={() => setText(null)}
          className={INPUT}
        />
      )}
    </Part>
  );
}

function Rest({ item, restMode, onChange }: Props) {
  const t = useTranslations("Editor");
  const colors = useColors();
  return (
    <>
      <RestChoice
        title={t(restMode === "round" ? "restRound" : "restHeading")}
        value={item.restSeconds}
        onChange={(restSeconds) => onChange({ ...item, restSeconds })}
      />
      {/* Intervals: the rest is an easy pace, not a stop. Offered on timed sets, where it fits. */}
      {(trackingModeOfDraft(item) === "duration" || item.activeRest) && (
        <View className="min-h-12 flex-row items-center gap-3">
          <View className="flex-1">
            <Text className="text-base text-foreground">{t("activeRest")}</Text>
            <Text className="text-sm text-muted-foreground">{t("activeRestHint")}</Text>
          </View>
          <Switch
            accessibilityLabel={t("activeRest")}
            accessibilityHint={t("activeRestHint")}
            value={item.activeRest}
            onValueChange={(activeRest) => onChange({ ...item, activeRest })}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.foreground}
          />
        </View>
      )}
    </>
  );
}

function Cues({ item, onChange }: Pick<Props, "item" | "onChange">) {
  const t = useTranslations("Editor");
  const [cue, setCue] = useState("");
  const setCues = (cues: string[]) => onChange({ ...item, cues });
  const full = item.cues.length >= WORKOUT_LIMITS.cues;
  function add() {
    if (!cue.trim() || full) return;
    setCues([...item.cues, cue.trim()]);
    setCue("");
  }
  return (
    <Part title={t("cues")}>
      {item.cues.map((text, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- cues are plain text in a fixed order
        <View key={index} className="flex-row items-center gap-1">
          <TextInput
            accessibilityLabel={t("cueLabel", { number: index + 1 })}
            value={text}
            multiline
            maxLength={CUE_MAX}
            onChangeText={(next) =>
              setCues(item.cues.map((c, i) => (i === index ? next.replaceAll("\n", " ") : c)))
            }
            className={`${INPUT} flex-1 py-3`}
          />
          <IconButton
            icon={X}
            label={t("removeCue", { number: index + 1 })}
            onPress={() => setCues(item.cues.filter((_, i) => i !== index))}
          />
        </View>
      ))}
      {!full && (
        <View className="flex-row items-center gap-2">
          <TextInput
            accessibilityLabel={t("addCue")}
            placeholder={t("addCue")}
            value={cue}
            maxLength={CUE_MAX}
            returnKeyType="done"
            submitBehavior="submit"
            onChangeText={setCue}
            onSubmitEditing={add}
            className={`${INPUT} flex-1`}
          />
          <View className="flex-row">
            <Button variant="outline" label={t("add")} disabled={!cue.trim()} onPress={add} />
          </View>
        </View>
      )}
    </Part>
  );
}
