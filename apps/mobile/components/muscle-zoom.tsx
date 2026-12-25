import { isMuscle } from "@formfuel/shared";
import Maximize2 from "lucide-react-native/icons/maximize-2";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { Press } from "./press";
import { useColors } from "./colors";
import { MuscleFigure, MuscleTag } from "./muscle-figure";
import { Sheet, SheetBody } from "./sheet";

/** The muscle figure as a button that opens it large, with the muscles named. */
export function MuscleZoom({
  name,
  primary,
  secondary = [],
  large = false,
  className,
}: {
  /** The exercise or workout the muscles belong to. */
  name: string;
  primary: readonly string[];
  secondary?: readonly string[];
  /** With the fibres, where it is big enough to see them. */
  large?: boolean;
  /** Its size, about 4:3. */
  className: string;
}) {
  const t = useTranslations("MuscleZoom");
  const colors = useColors();
  const [open, setOpen] = useState(false);
  if (![...primary, ...secondary].some(isMuscle)) return null;
  return (
    <>
      <Press
        accessibilityRole="button"
        accessibilityLabel={t("openFor", { name })}
        onPress={() => setOpen(true)}
        className={`shrink-0 overflow-hidden rounded-xl active:opacity-80 ${className}`}
      >
        <MuscleFigure large={large} primary={primary} secondary={secondary} />
        <View
          className={`absolute items-center justify-center rounded-full border border-border bg-background ${
            large ? "top-2 right-2 size-9" : "top-0.5 right-0.5 size-5"
          }`}
        >
          <Maximize2 size={large ? 16 : 11} color={colors.foreground} />
        </View>
      </Press>
      {open && (
        <ZoomSheet
          name={name}
          primary={primary}
          secondary={secondary}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ZoomSheet({
  name,
  primary,
  secondary,
  onClose,
}: {
  name: string;
  primary: readonly string[];
  secondary: readonly string[];
  onClose: () => void;
}) {
  const t = useTranslations("MuscleZoom");
  return (
    <Sheet title={name} description={t("description")} closeLabel={t("close")} onClose={onClose}>
      <SheetBody>
        <View className="gap-1 overflow-hidden rounded-2xl border border-border bg-background p-2">
          <View className="aspect-[290/268] w-full">
            <MuscleFigure large primary={primary} secondary={secondary} />
          </View>
          <View className="flex-row">
            {[t("front"), t("back")].map((side) => (
              <Text
                key={side}
                className="flex-1 text-center text-sm font-semibold text-muted-foreground"
              >
                {side}
              </Text>
            ))}
          </View>
        </View>
        <MuscleLists primary={primary} secondary={secondary} />
      </SheetBody>
    </Sheet>
  );
}

/** The main muscles, then the ones it also works. */
export function MuscleLists({
  primary,
  secondary,
}: {
  primary: readonly string[];
  secondary: readonly string[];
}) {
  const t = useTranslations("MuscleZoom");
  const also = secondary.filter((muscle) => !primary.includes(muscle));
  return (
    <>
      <MuscleList label={t(also.length > 0 ? "main" : "targets")} muscles={primary} />
      <MuscleList secondary label={t("also")} muscles={also} />
    </>
  );
}

function MuscleList({
  label,
  muscles,
  secondary = false,
}: {
  label: string;
  muscles: readonly string[];
  secondary?: boolean;
}) {
  const tMuscle = useTranslations("Muscles");
  if (muscles.length === 0) return null;
  const names = muscles.map((muscle) => (isMuscle(muscle) ? tMuscle(muscle) : muscle));
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${names.join(", ")}`}
      className="flex-row flex-wrap items-center gap-1.5"
    >
      <Text className="mr-1 text-sm font-semibold text-muted-foreground">{label}</Text>
      {names.map((name) => (
        <MuscleTag key={name} name={name} secondary={secondary} />
      ))}
    </View>
  );
}
