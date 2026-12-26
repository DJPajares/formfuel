import { type GymRecord, READINESS_SCALE } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import MapPin from "lucide-react-native/icons/map-pin";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "../button";
import { Chips } from "../chips";
import { Choices } from "../choices";
import { useColors } from "../colors";
import { SUMMARY_CARD } from "../summary";
import { Text } from "../text";

type ReadinessField = "readinessEnergy" | "readinessSoreness";

/**
 * The optional questions on the workout overview: where the client trains today and how they feel
 * (PRD §16). Each folds to one line once answered. Neither blocks the start, and neither shows
 * between the sets.
 */
export function BeforeStart({
  gyms,
  gym,
  needsPick,
  missing,
  onGym,
  asksReadiness,
  energy,
  soreness,
  onReadiness,
}: {
  /** The client's gyms; with none there is nothing to ask. */
  gyms: readonly GymRecord[];
  /** The gym picked, or their only one; null when not picked or somewhere else. */
  gym: GymRecord | null;
  needsPick: boolean;
  /** How many of the exercises are known not to be at that gym. */
  missing: number;
  onGym: (gymId: string | null) => void;
  /** False once a set is done: it is about how they feel before training. */
  asksReadiness: boolean;
  energy: number | null;
  soreness: number | null;
  onReadiness: (field: ReadinessField, value: number) => void;
}) {
  const t = useTranslations("Live");
  const asksGym = gyms.length > 0;
  if (!asksGym && !asksReadiness) return null;
  return (
    <View
      accessibilityLabel={t("beforeStart")}
      className={`gap-3 md:flex-row md:gap-6 ${SUMMARY_CARD}`}
    >
      {asksGym && (
        <GymPick gyms={gyms} gym={gym} needsPick={needsPick} missing={missing} onPick={onGym} />
      )}
      {asksGym && asksReadiness && <View className="h-px bg-border md:h-auto md:w-px" />}
      {asksReadiness && <Readiness energy={energy} soreness={soreness} onPick={onReadiness} />}
    </View>
  );
}

function GymPick({
  gyms,
  gym,
  needsPick,
  missing,
  onPick,
}: {
  gyms: readonly GymRecord[];
  gym: GymRecord | null;
  needsPick: boolean;
  missing: number;
  onPick: (gymId: string | null) => void;
}) {
  const t = useTranslations("AvailableAt");
  const colors = useColors();
  const [changing, setChanging] = useState(false);
  const label = gym?.name ?? t("elsewhere");
  if (needsPick || changing) {
    return (
      <View className="gap-2.5 md:flex-share">
        <View className="flex-row">
          <Title>{t("whereAsk")}</Title>
        </View>
        <Chips
          filled
          label={t("whereAsk")}
          options={[
            ...gyms.map(({ id, name }) => ({ value: id, label: name })),
            { value: null, label: t("elsewhere") },
          ]}
          value={needsPick ? undefined : (gym?.id ?? null)}
          onChange={(gymId) => {
            setChanging(false);
            onPick(gymId);
          }}
        />
      </View>
    );
  }
  return (
    <View className="md:flex-share">
      <Answer
        icon={<MapPin size={20} color={colors.primary} />}
        changeLabel={t("trainingAtLabel", { gym: label })}
        onChange={() => setChanging(true)}
      >
        {label}
      </Answer>
      {gym && missing > 0 && (
        <Text accessibilityLiveRegion="polite" className="pb-1 pl-7.5 text-sm text-warning">
          {t("missingHere", { count: missing })}
        </Text>
      )}
    </View>
  );
}

function Readiness({
  energy,
  soreness,
  onPick,
}: {
  energy: number | null;
  soreness: number | null;
  onPick: (field: ReadinessField, value: number) => void;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  const [changing, setChanging] = useState(false);
  if (energy !== null && soreness !== null && !changing) {
    return (
      <View className="md:flex-share">
        <Answer
          icon={<Check size={20} strokeWidth={2.75} color={colors.success} />}
          changeLabel={t("pulseChange", { energy, soreness })}
          onChange={() => setChanging(true)}
        >
          {t("pulseAnswer", { energy, soreness })}
        </Answer>
      </View>
    );
  }
  const rows = [
    {
      field: "readinessEnergy",
      label: t("pulseEnergy"),
      hint: t("pulseEnergyHint"),
      value: energy,
    },
    {
      field: "readinessSoreness",
      label: t("pulseSoreness"),
      hint: t("pulseSorenessHint"),
      value: soreness,
    },
  ] as const;
  return (
    <View className="gap-2.5 md:flex-share">
      <View className="flex-row items-center gap-2">
        <Title>{t("pulseTitle")}</Title>
        {changing && (
          <View className="-mt-3">
            <Button fit variant="quiet" label={t("pulseDone")} onPress={() => setChanging(false)} />
          </View>
        )}
      </View>
      {rows.map(({ field, label, hint, value }) => (
        <View key={field} className="flex-row items-center gap-2.5">
          <View className="w-20">
            <Text className="text-base leading-tight font-medium text-foreground md:text-sm">
              {label}
            </Text>
            <Text className="text-sm leading-tight text-muted-foreground">{hint}</Text>
          </View>
          <View className="flex-1">
            <Choices
              strong
              label={`${label}, ${hint}`}
              options={READINESS_SCALE.map((score) => ({
                value: score,
                label: String(score),
                accessibilityLabel: t("pulseScore", { label, score }),
              }))}
              value={value}
              onChange={(score) => onPick(field, score)}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

function Title({ children }: { children: string }) {
  const t = useTranslations("Live");
  return (
    <View className="flex-1 flex-row flex-wrap items-baseline justify-between gap-x-3">
      <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
        {children}
      </Text>
      <Text className="text-sm text-muted-foreground">{t("optional")}</Text>
    </View>
  );
}

/** A question that is answered: one line, with Change. */
function Answer({
  icon,
  changeLabel,
  onChange,
  children,
}: {
  icon: ReactNode;
  /** What the Change button says to a screen reader. */
  changeLabel: string;
  onChange: () => void;
  children: string;
}) {
  const t = useTranslations("Live");
  return (
    <View className="min-h-12 flex-row items-center gap-2.5">
      {icon}
      <Text className="flex-1 text-base font-semibold text-foreground">{children}</Text>
      <Button
        fit
        variant="quiet"
        label={t("change")}
        accessibilityLabel={changeLabel}
        onPress={onChange}
      />
    </View>
  );
}
