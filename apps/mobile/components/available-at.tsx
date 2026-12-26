import { type GymRecord, type GymSets, setGym } from "@formfuel/shared";
import { router } from "expo-router";
import MapPin from "lucide-react-native/icons/map-pin";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { Press } from "./press";
import { useAccount } from "../lib/account";
import { type Availability, saveGymSets } from "../lib/availability";
import { Button } from "./button";
import { MultiChips } from "./chips";
import { useColors } from "./colors";
import { Sheet, SheetBody } from "./sheet";

/** The names of the gyms among `ids`, in the person's own order. */
const namesOf = (gyms: readonly GymRecord[], ids: readonly string[]) =>
  gyms
    .filter((gym) => ids.includes(gym.id))
    .map((gym) => gym.name)
    .join(", ");

/** "Home, City", or "Not at Home" when no gym is known to have it. Empty when nothing is known. */
export function useGymWords(): (gyms: readonly GymRecord[], sets: GymSets | undefined) => string {
  const t = useTranslations("AvailableAt");
  return (gyms, sets) => {
    const yes = namesOf(gyms, sets?.gymIds ?? []);
    if (yes) return yes;
    const no = namesOf(gyms, sets?.notGymIds ?? []);
    return no && t("notAt", { gyms: no });
  };
}

/** Which of a person's gyms have an exercise. Nothing while that isn't known. */
export function AvailableAtText({
  availability,
  exerciseId,
}: {
  availability: Availability | undefined;
  exerciseId: string;
}) {
  const t = useTranslations("AvailableAt");
  const colors = useColors();
  const words = useGymWords();
  const text = availability && words(availability.gyms, availability.of(exerciseId));
  if (!text) return null;
  return (
    <View
      accessible
      accessibilityLabel={t("srLabel", { gyms: text })}
      className="flex-row items-center gap-1.5"
    >
      <MapPin size={14} color={colors.primary} style={{ flexShrink: 0 }} />
      <Text numberOfLines={2} className="shrink text-sm text-muted-foreground">
        {text}
      </Text>
    </View>
  );
}

/** One chip per gym: the ones that are on have the exercise. */
export function GymChips({
  gyms,
  sets,
  name,
  onChange,
}: {
  gyms: readonly GymRecord[];
  sets: GymSets | undefined;
  /** The exercise's. */
  name: string;
  onChange: (sets: GymSets) => void;
}) {
  const t = useTranslations("AvailableAt");
  const on = sets?.gymIds ?? [];
  const ids = gyms.map((gym) => gym.id);
  return (
    <MultiChips
      label={t("chipsLabel", { name })}
      options={gyms.map((gym) => ({ value: gym.id, label: gym.name }))}
      values={on}
      onChange={(next) => {
        const tapped = ids.find((id) => next.includes(id) !== on.includes(id));
        if (tapped) onChange(setGym(sets, tapped, next.includes(tapped), ids));
      }}
    />
  );
}

/** The client's own gyms for an exercise, as a line that opens the chips to change them. */
export function AvailableAtLine({
  availability,
  exerciseId,
  name,
  live = false,
}: {
  availability: Availability;
  exerciseId: string;
  name: string;
  /** In a workout, which the link to the gyms would leave. */
  live?: boolean;
}) {
  const t = useTranslations("AvailableAt");
  const colors = useColors();
  const words = useGymWords();
  const { account } = useAccount();
  const [open, setOpen] = useState(false);
  const { gyms } = availability;
  const sets = availability.of(exerciseId);
  const text = words(gyms, sets);
  const Icon = text ? MapPin : Plus;
  // The workout asks about gyms once, on its overview: here it only shows what is already known.
  if (live && !text && !open) return null;
  return (
    <>
      <Press
        accessibilityRole="button"
        accessibilityLabel={text ? t("editLabel", { name, text }) : t("addLabel", { name })}
        onPress={() => setOpen(true)}
        className="min-h-12 shrink flex-row items-center gap-1.5 active:opacity-80"
      >
        <Icon size={16} color={colors[text ? "primary" : "muted-foreground"]} />
        <Text className="shrink text-sm text-muted-foreground">{text || t("add")}</Text>
      </Press>
      {open && (
        <Sheet
          title={t("editTitle", { name })}
          description={gyms.length > 0 ? t("hint") : t("noGymsYet")}
          closeLabel={t("close")}
          onClose={() => setOpen(false)}
        >
          {gyms.length > 0 && (
            <SheetBody>
              <GymChips
                gyms={gyms}
                sets={sets}
                name={name}
                onChange={(next) => saveGymSets(account.id, exerciseId, next, sets)}
              />
            </SheetBody>
          )}
          <View className="flex-row gap-3">
            {!live && (
              <Button
                variant="outline"
                label={t(gyms.length === 0 ? "addGyms" : "manageGyms")}
                onPress={() => {
                  setOpen(false);
                  router.navigate("/settings");
                }}
              />
            )}
            <Button label={t("done")} onPress={() => setOpen(false)} />
          </View>
        </Sheet>
      )}
    </>
  );
}
