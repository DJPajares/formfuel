import {
  formatDuration,
  formatRepRange,
  type LoadBasis,
  type LoadUnit,
  normalizeRepRange,
  parseDurationSeconds,
  parseRepRange,
  type PlanSetDraft,
  SET_LIMITS,
  SET_TYPES,
  type SetType,
  stepDurationSeconds,
  stepLoadKg,
  toDisplayLoad,
  toStoredKg,
  type TrackingMode,
  typedRepRange,
} from "@formfuel/shared";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { type KeyboardTypeOptions, Platform, View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { IconButton } from "../button";
import { Choices } from "../choices";
import { useColors } from "../colors";
import { StepField } from "./step-field";

/** Digits with a dash, for "8-10". */
export const RANGE_KEYBOARD: KeyboardTypeOptions =
  Platform.OS === "ios" ? "numbers-and-punctuation" : "phone-pad";

const REPS_MAX = 500;
const RIR_MAX = 10;

const DOT: Record<SetType, string> = {
  warmup: "bg-set-warmup",
  working: "bg-set-working",
  drop: "bg-set-drop",
};

/** A typed number, null when blank, undefined while it isn't one. A comma is a decimal point too. */
function typedNumber(text: string): number | null | undefined {
  const trimmed = text.trim().replace(",", ".");
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** One planned set, with the targets that fit how the exercise is tracked. */
export function SetCard({
  set,
  number,
  unit,
  mode,
  loadBasis,
  onChange,
  onRemove,
}: {
  set: PlanSetDraft;
  number: number;
  unit: LoadUnit;
  mode: TrackingMode;
  loadBasis: LoadBasis;
  onChange: (patch: Partial<PlanSetDraft>) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("Editor");
  const colors = useColors();
  const [typing, setTyping] = useState(false);
  const { targetLoadKg: load, targetRir: rir } = set;
  const seconds = set.targetDurationSeconds ?? 30;
  const Chevron = typing ? ChevronUp : ChevronDown;
  const title = t("set", { number });
  const shownLoad = (kg: number | null) => (kg === null ? "" : String(toDisplayLoad(kg, unit)));
  return (
    <View className="gap-2 rounded-2xl border border-border bg-card p-3">
      <View className="flex-row items-center justify-between">
        {mode === "duration" ? (
          <Text className="text-base font-bold text-foreground">{title}</Text>
        ) : (
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("setTypeLabel", {
              number,
              type: t(`setType_${set.setType}`),
            })}
            accessibilityState={{ expanded: typing }}
            onPress={() => setTyping(!typing)}
            className="min-h-12 flex-row items-center gap-2 pr-3 active:opacity-80"
          >
            <Text className="text-base font-bold text-foreground">{title}</Text>
            <View className={`size-2.5 rounded-full ${DOT[set.setType]}`} />
            <Text className="text-base text-muted-foreground">{t(`setType_${set.setType}`)}</Text>
            <Chevron size={18} color={colors["muted-foreground"]} />
          </Press>
        )}
        <IconButton icon={Trash2} label={t("removeSet", { number })} onPress={onRemove} />
      </View>
      {typing && mode !== "duration" && (
        <Choices
          label={t("setType")}
          options={SET_TYPES.map((value) => ({ value, label: t(`setType_${value}`) }))}
          value={set.setType}
          onChange={(setType) => {
            onChange({ setType });
            setTyping(false);
          }}
        />
      )}
      {mode === "duration" ? (
        <View className="flex-row">
          <StepField
            heading={t("time")}
            label={t("timeLabel", { number })}
            value={formatDuration(seconds)}
            keyboard="default"
            canLower={seconds > 5}
            onText={(text) => {
              const typed = parseDurationSeconds(text);
              if (typed !== null) onChange({ targetDurationSeconds: typed });
              return formatDuration(typed ?? seconds);
            }}
            onStep={(direction) =>
              onChange({ targetDurationSeconds: stepDurationSeconds(seconds, direction) })
            }
          />
        </View>
      ) : (
        <>
          <View className="flex-row">
            <StepField
              heading={t("reps")}
              label={t("repsLabel", { number })}
              value={formatRepRange(set.repMin, set.repMax)}
              keyboard={RANGE_KEYBOARD}
              canLower={set.repMin > 0}
              canRaise={set.repMax < REPS_MAX}
              onText={(text, done) => {
                const range = done ? parseRepRange(text) : typedRepRange(text);
                if (range) onChange(range);
                const { repMin, repMax } = range ?? set;
                return formatRepRange(repMin, repMax);
              }}
              onStep={(direction) =>
                onChange(
                  normalizeRepRange(
                    Math.max(0, set.repMin + direction),
                    Math.min(REPS_MAX, Math.max(0, set.repMax + direction)),
                  ),
                )
              }
            />
          </View>
          {mode === "reps_load" && (
            <View className="flex-row gap-2">
              <StepField
                heading={t(`load_${loadBasis}`, { unit })}
                label={t(`loadLabel_${loadBasis}`, { number, unit })}
                value={shownLoad(load)}
                keyboard="decimal-pad"
                canLower={(load ?? 0) > 0}
                canRaise={(load ?? 0) < SET_LIMITS.loadKgMax}
                onText={(text) => {
                  const typed = typedNumber(text);
                  if (typed === undefined) return shownLoad(load);
                  const targetLoadKg =
                    typed === null ? null : Math.min(SET_LIMITS.loadKgMax, toStoredKg(typed, unit));
                  onChange({ targetLoadKg });
                  return shownLoad(targetLoadKg);
                }}
                onStep={(direction) =>
                  onChange({
                    targetLoadKg: Math.min(
                      SET_LIMITS.loadKgMax,
                      stepLoadKg(load ?? 0, unit, direction),
                    ),
                  })
                }
              />
              <StepField
                heading={t("rirHeading")}
                label={t("rirLabel", { number })}
                value={String(rir ?? "")}
                keyboard="number-pad"
                canLower={(rir ?? 0) > 0}
                canRaise={(rir ?? 0) < RIR_MAX}
                onText={(text) => {
                  const typed = typedNumber(text);
                  if (typed === undefined) return String(rir ?? "");
                  const targetRir = typed === null ? null : Math.min(RIR_MAX, Math.trunc(typed));
                  onChange({ targetRir });
                  return String(targetRir ?? "");
                }}
                // No target yet: + starts at 0.
                onStep={(direction) =>
                  onChange({ targetRir: Math.max(0, (rir ?? -1) + direction) })
                }
              />
            </View>
          )}
        </>
      )}
    </View>
  );
}
