import { GYM_LIMITS, type GymRecord, isUnset } from "@formfuel/shared";
import { router } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import MapPin from "lucide-react-native/icons/map-pin";
import Plus from "lucide-react-native/icons/plus";
import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Enter } from "../../components/motion";
import { Press } from "../../components/press";
import { Button, IconButton } from "../../components/button";
import { LoadState } from "../../components/calendar/load-state";
import { useColors } from "../../components/colors";
import { Field, FieldError } from "../../components/field";
import { Screen } from "../../components/screen";
import { Sheet, SheetBody } from "../../components/sheet";
import { SpokenText } from "../../components/spoken-text";
import { useAccount } from "../../lib/account";
import {
  addGym,
  type Availability,
  type GymEditError,
  removeGym,
  renameGym,
  useAvailabilityAnswer,
} from "../../lib/availability";

/** The client's gyms, and the way into which exercises each of them has (PRD §7). */
export default function GymsScreen() {
  const t = useTranslations("Gyms");
  const tAvailable = useTranslations("AvailableAt");
  const answer = useAvailabilityAnswer();
  const { data, renew } = answer;
  /** The gym being changed, "new" for one more. */
  const [open, setOpen] = useState<GymRecord | "new" | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  async function pull() {
    setRefreshing(true);
    await answer.refresh();
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => void pull()}>
      <View className="flex-row items-center gap-2">
        <IconButton
          icon={ChevronLeft}
          label={t("back")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))}
        />
        <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
      </View>
      <Text className="text-base text-muted-foreground">{t("description")}</Text>
      {data ? (
        <Enter className="gap-4">
          <Gyms availability={data} onOpen={setOpen} />
        </Enter>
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
    </Screen>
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
      {gyms.length > 0 && (
        <View className="rounded-2xl border border-border bg-card px-2 py-1">
          {gyms.map((gym) => (
            <View key={gym.id} className="min-h-16 flex-row items-center gap-3 pl-2">
              <MapPin size={20} color={colors.primary} />
              <View className="flex-1 py-2">
                <Text className="text-base font-semibold text-card-foreground">{gym.name}</Text>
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
        </View>
      )}
      {gyms.length < GYM_LIMITS.maxPerUser && (
        <View className="flex-row">
          <Button
            variant={gyms.length === 0 ? "primary" : "outline"}
            icon={Plus}
            label={t("addGym")}
            onPress={() => onOpen("new")}
          />
        </View>
      )}
      <Press
        accessibilityRole="link"
        onPress={() => router.navigate("/gyms/exercises")}
        className="min-h-16 flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-80"
      >
        <View className="flex-1 gap-0.5">
          <Text className="text-lg font-semibold text-card-foreground">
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
