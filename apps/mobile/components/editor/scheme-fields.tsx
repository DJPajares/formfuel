import {
  formatRepRange,
  parseRepRange,
  type SupersetScheme,
  typedRepRange,
} from "@formfuel/shared";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { RANGE_KEYBOARD } from "./set-card";
import { StepField } from "./step-field";

const MAX_ROUNDS = 20;
const REPS_MAX = 500;

/** Rounds and reps, set once for every exercise in a superset. */
export function SchemeFields({
  value,
  onChange,
}: {
  value: SupersetScheme;
  onChange: (next: SupersetScheme) => void;
}) {
  const t = useTranslations("Editor");
  const { rounds, repMin, repMax } = value;
  const setRounds = (next: number) => {
    const clamped = Math.max(1, Math.min(MAX_ROUNDS, next));
    onChange({ ...value, rounds: clamped });
    return String(clamped);
  };
  return (
    <View className="flex-row gap-2">
      <StepField
        heading={t("rounds")}
        label={t("rounds")}
        value={String(rounds)}
        keyboard="number-pad"
        canLower={rounds > 1}
        canRaise={rounds < MAX_ROUNDS}
        onText={(text) => {
          const typed = Number.parseInt(text, 10);
          return typed >= 1 ? setRounds(typed) : String(rounds);
        }}
        onStep={(direction) => setRounds(rounds + direction)}
      />
      <StepField
        heading={t("reps")}
        label={t("reps")}
        value={formatRepRange(repMin, repMax)}
        keyboard={RANGE_KEYBOARD}
        canLower={repMin > 1}
        canRaise={repMax < REPS_MAX}
        onText={(text, done) => {
          const range = done ? parseRepRange(text) : typedRepRange(text);
          if (range) onChange({ ...value, ...range });
          const next = range ?? value;
          return formatRepRange(next.repMin, next.repMax);
        }}
        onStep={(direction) =>
          onChange({ ...value, repMin: repMin + direction, repMax: repMax + direction })
        }
      />
    </View>
  );
}
