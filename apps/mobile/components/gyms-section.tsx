import { GYM_LIMITS, type GymRecord, isUnset } from "@formfuel/shared";
import { router } from "expo-router";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import MapPin from "lucide-react-native/icons/map-pin";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { Press } from "./press";
import { Button, IconButton } from "./button";
import { LoadState } from "./calendar/load-state";
import { useColors } from "./colors";
import { Field, FieldError } from "./field";
import { GroupLabel } from "./page-title";
import { Sheet, SheetBody } from "./sheet";
import { SpokenText } from "./spoken-text";
import { useAccount } from "../lib/account";
import {
  addGym,
  type Availability,
  type GymEditError,
  removeGym,
  renameGym,
  useAvailabilityAnswer,
} from "../lib/availability";

/** In Settings: the client's gyms, and the way into which exercises each of them has (PRD §7). */
export function GymsSection() {
  const t = useTranslations("Gyms");
  const tAvailable = useTranslations("AvailableAt");
  const answer = useAvailabilityAnswer();
  const { data, renew } = answer;
  /** The gym being changed, "new" for one more. */
  const [open, setOpen] = useState<GymRecord | "new" | null>(null);
  return (
    <View className="gap-2.5">
      <GroupLabel>{t("title")}</GroupLabel>
      <Text className="mx-1 -mt-1 text-sm text-muted-foreground">{t("description")}</Text>
      {data ? (
        <Gyms availability={data} onOpen={setOpen} />
      ) : (
        <LoadState answer={answer} error={tAvailable("loadFailed")} />
      )}
      {open && (
        <GymSheet
          gym={open === "new" ? null : open}
          onChanged={() => {
            setOpen(null);
            void renew();
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </View>
  );
}

function Gyms({
  availability: { gyms, exercises, of },
  onOpen,
}: {
  availability: Availability;
  onOpen: (gym: GymRecord | "new") => void;
}) {
  const t = useTranslations("Gyms");
  const colors = useColors();
  const set = exercises.filter((exercise) => !isUnset(of(exercise.exerciseId))).length;
  const countAt = (gymId: string) =>
    exercises.filter((exercise) => of(exercise.exerciseId)?.gymIds.includes(gymId)).length;
  return (
    <>
      <View className="rounded-2xl border border-border bg-card p-1.5">
        {gyms.map((gym) => (
          <View key={gym.id} className="min-h-14 flex-row items-center gap-3 pl-3">
            <View className="size-9 items-center justify-center rounded-xl bg-primary/15">
              <MapPin size={16} color={colors.primary} />
            </View>
            <View className="flex-1">
              <Text numberOfLines={1} className="text-base font-medium text-card-foreground">
                {gym.name}
              </Text>
              <Text className="text-sm text-muted-foreground">
                {t("exerciseCount", { count: countAt(gym.id) })}
              </Text>
            </View>
            <IconButton
              icon={Ellipsis}
              label={t("moreFor", { name: gym.name })}
              onPress={() => onOpen(gym)}
            />
          </View>
        ))}
        {gyms.length < GYM_LIMITS.maxPerUser && (
          <Press
            accessibilityRole="button"
            onPress={() => onOpen("new")}
            className="min-h-14 flex-row items-center gap-3 px-3 active:opacity-80"
          >
            <View className="size-9 items-center justify-center rounded-xl border border-dashed border-input">
              <Plus size={16} color={colors.primary} />
            </View>
            <Text className="text-base font-medium text-primary">{t("addGym")}</Text>
          </Press>
        )}
      </View>
      <Press
        accessibilityRole="link"
        onPress={() => router.navigate("/gyms/exercises")}
        className="min-h-14 flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 active:opacity-80"
      >
        <View className="flex-1">
          <Text className="text-base font-medium text-card-foreground">
            {t("availabilityLink")}
          </Text>
          <Text className="text-sm text-muted-foreground">
            {exercises.length === 0
              ? t("availabilityEmpty")
              : t("availabilitySummary", { set, total: exercises.length })}
          </Text>
        </View>
        <ChevronRight size={20} color={colors["muted-foreground"]} />
      </Press>
    </>
  );
}

/** Names a new gym, or renames and removes one. */
function GymSheet({
  gym,
  onChanged,
  onClose,
}: {
  gym: GymRecord | null;
  onChanged: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("Gyms");
  const { account } = useAccount();
  const [name, setName] = useState(gym?.name ?? "");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<GymEditError | null>(null);
  const same = !name.trim() || name.trim() === gym?.name;

  async function run(change: Promise<GymEditError | null>) {
    setBusy(true);
    setError(null);
    const failed = await change;
    if (failed === null) return onChanged();
    setError(failed);
    setBusy(false);
  }
  const submit = () => {
    if (same || busy) return;
    void run(gym ? renameGym(account.id, gym.id, name) : addGym(account.id, name));
  };

  return (
    <Sheet
      title={gym ? gym.name : t("addGym")}
      closeLabel={t("close")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <SheetBody>
        <View className="flex-row">
          <Field
            label={t("nameLabel")}
            placeholder={t("namePlaceholder")}
            value={name}
            maxLength={GYM_LIMITS.nameMaxLength}
            returnKeyType="done"
            onChangeText={setName}
            onSubmitEditing={submit}
          />
        </View>
      </SheetBody>
      {error && <FieldError>{t(`error.${error}`, { max: GYM_LIMITS.maxPerUser })}</FieldError>}
      {gym && asking ? (
        <>
          <SpokenText urgent className="text-base font-medium text-foreground">
            {t("removeConfirm", { name: gym.name })}
          </SpokenText>
          <View className="flex-row gap-3">
            <Button
              variant="outline"
              label={t("cancel")}
              disabled={busy}
              onPress={() => setAsking(false)}
            />
            <Button
              variant="danger"
              label={t("remove")}
              disabled={busy}
              onPress={() => void run(removeGym(account.id, gym.id))}
            />
          </View>
        </>
      ) : (
        <View className="flex-row gap-3">
          {gym && (
            <Button
              variant="danger"
              label={t("remove")}
              disabled={busy}
              onPress={() => {
                setError(null);
                setAsking(true);
              }}
            />
          )}
          <Button label={t(gym ? "save" : "add")} disabled={same || busy} onPress={submit} />
        </View>
      )}
    </Sheet>
  );
}
