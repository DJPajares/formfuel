import {
  EQUIPMENT,
  EQUIPMENT_FILTER_GROUPS,
  type EquipmentFilterGroup,
  EXERCISE_CATEGORIES,
  type ExerciseFilters,
  isEquipmentFilterGroup,
  MUSCLE_GROUPS,
} from "@formfuel/shared";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Chips } from "../chips";
import { useExerciseWords } from "./words";

export const NO_FILTERS: Required<ExerciseFilters> = {
  category: null,
  group: null,
  equipment: null,
};

const EQUIPMENT_GROUPS = Object.keys(EQUIPMENT_FILTER_GROUPS) as EquipmentFilterGroup[];

/** What kind of exercise, for which muscles and with what. */
export function ExerciseFilterFields({
  value,
  onChange,
}: {
  value: Required<ExerciseFilters>;
  onChange: (value: Required<ExerciseFilters>) => void;
}) {
  const t = useTranslations("Editor");
  const tGroup = useTranslations("MuscleGroups");
  const tEquipmentGroup = useTranslations("EquipmentGroups");
  const words = useExerciseWords();
  return (
    <>
      <Filter
        title={t("category")}
        options={EXERCISE_CATEGORIES.map((id) => ({ value: id, label: words.category(id) }))}
        value={value.category}
        onChange={(category) => onChange({ ...value, category })}
      />
      <Filter
        title={t("muscleGroup")}
        options={MUSCLE_GROUPS.map((id) => ({ value: id, label: tGroup(id) }))}
        value={value.group}
        onChange={(group) => onChange({ ...value, group })}
      />
      <Filter
        title={t("equipment")}
        options={[...EQUIPMENT_GROUPS, ...EQUIPMENT].map((id) => ({
          value: id,
          label: isEquipmentFilterGroup(id) ? tEquipmentGroup(id) : words.equipment(id),
        }))}
        value={value.equipment}
        onChange={(equipment) => onChange({ ...value, equipment })}
      />
    </>
  );
}

export function Filter<T extends string>({
  title,
  any,
  options,
  value,
  onChange,
}: {
  title: string;
  /** What none picked is called. */
  any?: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  const t = useTranslations("Editor");
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-sm font-semibold text-foreground">
        {title}
      </Text>
      <Chips<T | null>
        label={title}
        options={[{ value: null, label: any ?? t("any") }, ...options]}
        value={value}
        onChange={onChange}
      />
    </View>
  );
}
