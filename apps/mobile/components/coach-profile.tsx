import { initialsOf } from "@formfuel/shared";
import Eye from "lucide-react-native/icons/eye";
import Pencil from "lucide-react-native/icons/pencil";
import UserPlus from "lucide-react-native/icons/user-plus";
import UserRound from "lucide-react-native/icons/user-round";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, Switch, View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { AppUpdate } from "./app-update";
import { Button } from "./button";
import { Avatar } from "./clients/avatar";
import { InviteSheet } from "./clients/invite-sheet";
import { CoachDetails, CoachFacts, CoachSpecialties, useCoachWhere } from "./coach-details";
import { CoachProfileEditor, type CoachProfilePart } from "./coach-profile-editors";
import { useColors } from "./colors";
import { DisplayNameSheet } from "./display-name";
import { FieldError } from "./field";
import { ProfileGlow } from "./glow";
import { GroupLabel, PageTitle } from "./page-title";
import { Press } from "./press";
import { ProfileColumns, ProfileNumbers } from "./profile-card";
import { Screen } from "./screen";
import { Section } from "./section";
import { Sheet, SheetBody } from "./sheet";
import { useAccount } from "../lib/account";
import {
  type CoachProfile as Profile,
  hasCoachDetails,
  saveCoachProfile,
  useMyCoachProfile,
} from "../lib/coaches";
import { useMyStats } from "../lib/me";

/**
 * Who the coach is and how they coach, as the people they invite and their clients see it
 * (PRD §4.4). A pencil on each part changes it.
 */
export function CoachProfile() {
  const t = useTranslations("CoachProfile");
  const tProfile = useTranslations("Profile");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { account } = useAccount();
  const { data: profile, failed, refresh, renew } = useMyCoachProfile();
  const [editing, setEditing] = useState(false);
  const [part, setPart] = useState<CoachProfilePart | null>(null);
  const [sheet, setSheet] = useState<"preview" | "invite" | null>(null);

  async function save(change: Partial<Profile>) {
    const saved = await saveCoachProfile(account.id, change);
    if (saved) await renew();
    return saved;
  }

  // Turning "Taking new clients" off is a choice too, so it counts as filled in.
  const empty = profile && profile.takingClients && !hasCoachDetails(profile);
  const hasFacts =
    profile &&
    [profile.experienceYears, profile.checkIns, profile.languages, profile.certifications].some(
      (fact) => fact !== null,
    );

  return (
    <Screen>
      <PageTitle title={tProfile("title")}>
        {profile && (
          <Button
            small
            round
            fit
            variant={editing ? "primary" : "outline"}
            label={t(editing ? "done" : "edit")}
            onPress={() => setEditing(!editing)}
          />
        )}
      </PageTitle>
      {profile ? (
        <>
          <ProfileColumns
            card={
              <Intro
                profile={profile}
                editing={editing}
                save={save}
                onEdit={() => setPart("intro")}
                onPreview={() => setSheet("preview")}
                onInvite={() => setSheet("invite")}
              />
            }
          >
            {empty && !editing ? (
              <Section title={t("emptyTitle")} body={t("emptyBody")}>
                <View className="flex-row">
                  <Button fit label={t("emptyAction")} onPress={() => setEditing(true)} />
                </View>
              </Section>
            ) : (
              <>
                <Part
                  title={t("about")}
                  edit={editing && t("editAbout")}
                  onEdit={() => setPart("about")}
                >
                  {profile.bio ? (
                    <Text className="text-base text-card-foreground">{profile.bio}</Text>
                  ) : (
                    editing && <Hint>{t("aboutEmpty")}</Hint>
                  )}
                </Part>
                <Part
                  title={t("specialties")}
                  edit={editing && t("editSpecialties")}
                  onEdit={() => setPart("specialties")}
                >
                  {profile.specialties.length > 0 ? (
                    <CoachSpecialties profile={profile} />
                  ) : (
                    editing && <Hint>{t("specialtiesEmpty")}</Hint>
                  )}
                </Part>
                <Part title={t("how")} edit={editing && t("editHow")} onEdit={() => setPart("how")}>
                  {hasFacts ? (
                    <CoachFacts profile={profile} />
                  ) : (
                    editing && <Hint>{t("howEmpty")}</Hint>
                  )}
                </Part>
              </>
            )}
            {editing && <Text className="mx-1 text-sm text-muted-foreground">{t("editHint")}</Text>}
            <AppUpdate />
          </ProfileColumns>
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

/** One part of the profile. Only shown when it has something, or with a pencil to change it. */
function Part({
  title,
  edit,
  onEdit,
  children,
}: {
  title: string;
  /** What the pencil says, or false when nothing is being changed. */
  edit: string | false;
  onEdit: () => void;
  children: ReactNode;
}) {
  if (!children) return null;
  return (
    <View className="gap-2.5">
      <View className="min-h-10 flex-row items-center justify-between gap-2">
        <GroupLabel>{title}</GroupLabel>
        {edit && <EditButton label={edit} onPress={onEdit} />}
      </View>
      <View className="rounded-2xl border border-border bg-card p-4 md:p-5">{children}</View>
    </View>
  );
}

function EditButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="size-11 items-center justify-center rounded-full bg-surface-raised active:opacity-80"
    >
      <Pencil size={16} color={colors.primary} />
    </Press>
  );
}

function Intro({
  profile,
  editing,
  save,
  onEdit,
  onPreview,
  onInvite,
}: {
  profile: Profile;
  editing: boolean;
  save: (change: Partial<Profile>) => Promise<boolean>;
  onEdit: () => void;
  onPreview: () => void;
  onInvite: () => void;
}) {
  const t = useTranslations("CoachProfile");
  const tCard = useTranslations("ProfileCard");
  const colors = useColors();
  const { me } = useAccount();
  const stats = useMyStats();
  const where = useCoachWhere(profile);
  const name = me.data?.displayName ?? "";
  const [naming, setNaming] = useState(false);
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
    <View className="overflow-hidden rounded-2xl border border-border bg-card">
      <ProfileGlow />
      <View className="items-center gap-3 px-5 pt-6">
        <View
          accessible={false}
          aria-hidden
          className="size-24 items-center justify-center rounded-full border-2 border-primary bg-surface-raised"
        >
          {initialsOf(name) ? (
            <Text className="text-3xl font-bold text-primary">{initialsOf(name)}</Text>
          ) : (
            <UserRound size={36} color={colors.primary} />
          )}
        </View>
        <View className={`max-w-full flex-row items-center gap-1 ${editing ? "pl-12" : ""}`}>
          <Text
            accessibilityRole="header"
            className="shrink text-center text-2xl font-semibold text-card-foreground"
          >
            {name || t("unnamed")}
          </Text>
          {editing && <EditButton label={tCard("editName")} onPress={() => setNaming(true)} />}
        </View>
        <View className="items-center gap-1">
          {profile.headline && (
            <Text className="text-center text-base text-card-foreground">{profile.headline}</Text>
          )}
          {where !== "" && (
            <Text className="text-center text-sm text-muted-foreground">{where}</Text>
          )}
          {editing && !profile.headline && !where && (
            <Text className="text-center text-sm text-muted-foreground">{t("introEmpty")}</Text>
          )}
          {editing && (
            <Button
              small
              fit
              variant="quiet"
              icon={Pencil}
              label={t("editIntro")}
              onPress={onEdit}
            />
          )}
        </View>
        {editing ? (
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
        ) : (
          <TakingBadge taking={profile.takingClients} />
        )}
        {failed && <FieldError>{t("saveFailed")}</FieldError>}
        {!editing && (
          <View className="w-full gap-2 lg:flex-row">
            <View className="flex-row lg:flex-share">
              <Button small icon={UserPlus} label={t("invite")} onPress={onInvite} />
            </View>
            <View className="flex-row lg:flex-share">
              <Button
                small
                variant="outline"
                icon={Eye}
                label={t("seeAsClient")}
                onPress={onPreview}
              />
            </View>
          </View>
        )}
      </View>
      <ProfileNumbers view="coach" stats={stats} />
      {naming && <DisplayNameSheet onClose={() => setNaming(false)} />}
    </View>
  );
}

function TakingBadge({ taking }: { taking: boolean }) {
  const t = useTranslations("CoachProfile");
  return (
    <View
      className={`flex-row items-center gap-1.5 rounded-full px-3 py-1 ${
        taking ? "bg-success/15" : "bg-surface-raised"
      }`}
    >
      <View className={`size-1.5 rounded-full ${taking ? "bg-success" : "bg-muted-foreground"}`} />
      <Text className={`text-sm font-medium ${taking ? "text-success" : "text-muted-foreground"}`}>
        {t(taking ? "taking" : "notTaking")}
      </Text>
    </View>
  );
}

/** What someone they invite sees before accepting. */
function Preview({ profile, onClose }: { profile: Profile; onClose: () => void }) {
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
          <Avatar name={name} coach large />
          <View className="flex-1 gap-0.5">
            <Text className="text-xl font-bold text-foreground">{name}</Text>
            {profile.headline && (
              <Text className="text-base text-foreground">{profile.headline}</Text>
            )}
            {where !== "" && <Text className="text-sm text-muted-foreground">{where}</Text>}
          </View>
        </View>
        <View className="flex-row">
          <TakingBadge taking={profile.takingClients} />
        </View>
        <CoachDetails profile={profile} />
      </SheetBody>
    </Sheet>
  );
}
