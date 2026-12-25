import type { GymRecord } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import MapPin from "lucide-react-native/icons/map-pin";
import { useState } from "react";
import { Text } from "react-native";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { useColors } from "../colors";
import { Sheet, SheetBody } from "../sheet";

/** The gym the client trains at now. With two or more it asks once per workout. */
export function TrainingAt({
  gyms,
  gym,
  needsPick,
  onPick,
}: {
  gyms: readonly GymRecord[];
  /** Null when it isn't known, or is somewhere else. */
  gym: GymRecord | null;
  needsPick: boolean;
  onPick: (gymId: string | null) => void;
}) {
  const t = useTranslations("AvailableAt");
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const label = gym?.name ?? t(needsPick ? "whereAsk" : "elsewhere");
  const tone = colors[needsPick ? "primary-foreground" : "primary"];
  return (
    <>
      <Press
        accessibilityRole="button"
        accessibilityLabel={needsPick ? label : t("trainingAtLabel", { gym: label })}
        onPress={() => setOpen(true)}
        className={`min-h-12 max-w-full flex-row items-center gap-1.5 rounded-full border border-primary px-3.5 active:opacity-80 ${
          needsPick ? "bg-primary" : "bg-primary/10"
        }`}
      >
        <MapPin size={16} color={tone} />
        <Text
          numberOfLines={1}
          className={`shrink text-sm font-semibold ${
            needsPick ? "text-primary-foreground" : "text-foreground"
          }`}
        >
          {label}
        </Text>
        <ChevronDown size={16} color={tone} />
      </Press>
      {open && (
        <Sheet title={t("trainingAt")} closeLabel={t("close")} onClose={() => setOpen(false)}>
          <SheetBody>
            {[...gyms, { id: null, name: t("elsewhere") }].map((option) => {
              const on = !needsPick && option.id === (gym?.id ?? null);
              return (
                <Press
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    setOpen(false);
                    onPick(option.id);
                  }}
                  className={`min-h-14 flex-row items-center gap-3 rounded-xl border px-4 py-2 active:opacity-80 ${
                    on ? "border-primary bg-primary/10" : "border-border"
                  }`}
                >
                  <Text className="flex-1 text-base font-medium text-foreground">
                    {option.name}
                  </Text>
                  {on && <Check size={20} color={colors.primary} />}
                </Press>
              );
            })}
          </SheetBody>
        </Sheet>
      )}
    </>
  );
}
