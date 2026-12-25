import { router } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import Eye from "lucide-react-native/icons/eye";
import Pencil from "lucide-react-native/icons/pencil";
import UserPlus from "lucide-react-native/icons/user-plus";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, Switch, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "../components/button";
import { Avatar } from "../components/clients/avatar";
import { InviteSheet } from "../components/clients/invite-sheet";
import {
  CoachDetails,
  CoachFacts,
  CoachSpecialties,
  useCoachWhere,
} from "../components/coach-details";
import { CoachProfileEditor, type CoachProfilePart } from "../components/coach-profile-editors";
import { useColors } from "../components/colors";
import { FieldError } from "../components/field";
import { Screen } from "../components/screen";
import { Section } from "../components/section";
import { Sheet, SheetBody } from "../components/sheet";
import { useAccount } from "../lib/account";
import { type CoachProfile, saveCoachProfile, useMyCoachProfile } from "../lib/coaches";

/**
 * Who the coach is and how they coach, as the people they invite and their clients see it
 * (PRD §4.4). A pencil on each part changes it.
 */
export default function CoachProfileScreen() {
  const t = useTranslations("CoachProfile");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { account } = useAccount();
  const { data: profile, failed, refresh, renew } = useMyCoachProfile();
  const [part, setPart] = useState<CoachProfilePart | null>(null);
  const [sheet, setSheet] = useState<"preview" | "invite" | null>(null);

  async function save(change: Partial<CoachProfile>) {
    const saved = await saveCoachProfile(account.id, change);
    if (saved) await renew();
    return saved;
  }

  return (
    <Screen>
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
      {profile ? (
        <>
          <Intro profile={profile} save={save} onEdit={() => setPart("intro")} />
          <View className="flex-row gap-3">
            <Button
              variant="outline"
              icon={Eye}
              label={t("seeAsClient")}
              onPress={() => setSheet("preview")}
            />
            <Button icon={UserPlus} label={t("invite")} onPress={() => setSheet("invite")} />
          </View>
          <Part title={t("about")} edit={t("editAbout")} onEdit={() => setPart("about")}>
            {profile.bio ? (
              <Text className="text-base text-card-foreground">{profile.bio}</Text>
            ) : (
              <Hint>{t("aboutEmpty")}</Hint>
            )}
          </Part>
          <Part
            title={t("specialties")}
            edit={t("editSpecialties")}
            onEdit={() => setPart("specialties")}
          >
            {profile.specialties.length > 0 ? (
              <CoachSpecialties profile={profile} />
            ) : (
              <Hint>{t("specialtiesEmpty")}</Hint>
            )}
          </Part>
          <Part title={t("how")} edit={t("editHow")} onEdit={() => setPart("how")}>
            <CoachFacts profile={profile} />
            {[
              profile.experienceYears,
              profile.checkIns,
              profile.languages,
              profile.certifications,
            ].every((fact) => fact === null) && <Hint>{t("howEmpty")}</Hint>}
          </Part>
          <Text className="px-1 text-sm text-muted-foreground">{t("editHint")}</Text>
          {part && (
            <CoachProfileEditor
              part={part}
              profile={profile}
              save={save}
              onClose={() => setPart(null)}
            />
          )}
          {sheet === "preview" && <Preview profile={profile} onClose={() => setSheet(null)} />}
          {sheet === "invite" && <InviteSheet onClose={() => setSheet(null)} />}
        </>
      ) : failed ? (
        <Section title={t("loadFailedTitle")} body={t("loadFailed")}>
          <View className="flex-row">
            <Button variant="secondary" label={tStates("retry")} onPress={() => void refresh()} />
          </View>
        </Section>
      ) : (
        <ActivityIndicator
          accessibilityLabel={tStates("loading")}
          color={colors.primary}
          className="py-12"
        />
      )}
    </Screen>
  );
}

const Hint = ({ children }: { children: string }) => (
  <Text className="text-base text-muted-foreground">{children}</Text>
);

/** One part of the profile, with a pencil that changes it. */
function Part({
  title,
  edit,
  onEdit,
  children,
}: {
  title: string;
  edit: string;
  onEdit: () => void;
  children: ReactNode;
}) {
  return (
    <View className="gap-2 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-center gap-2">
        <Text
          accessibilityRole="header"
          className="flex-1 text-lg font-semibold text-card-foreground"
        >
          {title}
        </Text>
        <IconButton icon={Pencil} label={edit} onPress={onEdit} />
      </View>
      {children}
    </View>
  );
}

function Intro({
  profile,
  save,
  onEdit,
}: {
  profile: CoachProfile;
  save: (change: Partial<CoachProfile>) => Promise<boolean>;
  onEdit: () => void;
}) {
  const t = useTranslations("CoachProfile");
  const colors = useColors();
  const { me } = useAccount();
  const where = useCoachWhere(profile);
  const name = me.data?.displayName ?? "";
  /** What the switch was set to, until the server has it. */
  const [taking, setTaking] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  async function setTakingClients(takingClients: boolean) {
    setTaking(takingClients);
    setFailed(false);
    setFailed(!(await save({ takingClients })));
    setTaking(null);
  }

  return (
    <View className="gap-4 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-center gap-3">
        <Avatar name={name} large />
        <View className="flex-1 gap-0.5">
          <Text className="text-xl font-bold text-card-foreground">{name || t("unnamed")}</Text>
          {profile.headline && (
            <Text className="text-base text-card-foreground">{profile.headline}</Text>
          )}
          {where !== "" && <Text className="text-sm text-muted-foreground">{where}</Text>}
          {!profile.headline && !where && (
            <Text className="text-sm text-muted-foreground">{t("introEmpty")}</Text>
          )}
        </View>
        <IconButton icon={Pencil} label={t("editIntro")} onPress={onEdit} />
      </View>
      <View className="min-h-12 flex-row items-center justify-between gap-3 rounded-xl bg-surface-raised px-4">
        <Text className="flex-1 text-base text-foreground">{t("taking")}</Text>
        <Switch
          accessibilityLabel={t("taking")}
          value={taking ?? profile.takingClients}
          disabled={taking !== null}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor={colors.foreground}
          onValueChange={(on) => void setTakingClients(on)}
        />
      </View>
      {failed && <FieldError>{t("saveFailed")}</FieldError>}
    </View>
  );
}

/** What someone they invite sees before accepting. */
function Preview({ profile, onClose }: { profile: CoachProfile; onClose: () => void }) {
  const t = useTranslations("CoachProfile");
  const { me } = useAccount();
  const where = useCoachWhere(profile);
  const name = me.data?.displayName || t("unnamed");
  return (
    <Sheet
      title={t("previewTitle")}
      description={t("previewHint")}
      closeLabel={t("close")}
      onClose={onClose}
    >
      <SheetBody>
        <View className="flex-row items-center gap-3">
          <Avatar name={name} large />
          <View className="flex-1 gap-0.5">
            <Text className="text-xl font-bold text-foreground">{name}</Text>
            {profile.headline && (
              <Text className="text-base text-foreground">{profile.headline}</Text>
            )}
            {where !== "" && <Text className="text-sm text-muted-foreground">{where}</Text>}
          </View>
        </View>
        <Text className="text-sm font-semibold text-foreground">
          {t(profile.takingClients ? "taking" : "notTaking")}
        </Text>
        <CoachDetails profile={profile} />
      </SheetBody>
    </Sheet>
  );
}
