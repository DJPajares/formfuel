import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import { useState } from "react";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount } from "../lib/account";
import { type Coach, hasCoachDetails, leaveCoach, useCoaches } from "../lib/coaches";
import { Button, IconButton } from "./button";
import { LoadState } from "./calendar/load-state";
import { Avatar } from "./clients/avatar";
import { CoachDetails, useCoachWhere } from "./coach-details";
import { FieldError } from "./field";
import { Sheet } from "./sheet";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** On Profile: who coaches the client, and a way to stop with each (PRD §14.1). */
export function CoachSection() {
  const t = useTranslations("CoachSection");
  const { me, overview } = useAccount();
  const answer = useCoaches();
  const { data } = answer;
  const [leaving, setLeaving] = useState<Coach | null>(null);
  if (data?.coaches.length === 0) return null;
  // "Your plan now" only helps when there is more than one plan to train with.
  const several =
    data && (data.coaches.length > 1 || data.trainingWith !== data.coaches[0]?.coachId);
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
        {t("title", { count: data?.coaches.length ?? 1 })}
      </Text>
      {data ? (
        data.coaches.map((coach) => (
          <CoachCard
            key={coach.coachId}
            coach={coach}
            trainingNow={Boolean(several) && coach.coachId === data.trainingWith}
            onLeave={() => setLeaving(coach)}
          />
        ))
      ) : (
        <LoadState answer={answer} error={t("loadFailed")} />
      )}
      {leaving && (
        <LeaveSheet
          coach={leaving}
          onClose={() => setLeaving(null)}
          onLeft={() => {
            setLeaving(null);
            void Promise.all([answer.renew(), me.renew(), overview.renew()]);
          }}
        />
      )}
    </View>
  );
}

function CoachCard({
  coach: { name, since, profile },
  trainingNow,
  onLeave,
}: {
  coach: Coach;
  trainingNow: boolean;
  onLeave: () => void;
}) {
  const t = useTranslations("CoachSection");
  const format = useFormatter();
  // When the screen opened, for "together for N weeks".
  const [openedAt] = useState(Date.now);
  const [open, setOpen] = useState(false);
  const shown = name || t("unnamed");
  const started = new Date(since);
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-center gap-3">
        <Avatar name={name} large />
        <View className="flex-1 gap-0.5">
          <Text className="text-lg font-semibold text-card-foreground">{shown}</Text>
          {trainingNow && (
            <Text className="text-sm font-semibold text-primary">{t("trainingNow")}</Text>
          )}
          {profile?.headline && (
            <Text className="text-base text-card-foreground">{profile.headline}</Text>
          )}
          <Text className="text-sm text-muted-foreground">
            {t("together", {
              weeks: Math.max(0, Math.floor((openedAt - started.getTime()) / WEEK_MS)),
              date: format.dateTime(started, {
                dateStyle: "medium",
                timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
              }),
            })}
          </Text>
        </View>
        <IconButton icon={Ellipsis} label={t("options", { name: shown })} onPress={onLeave} />
      </View>
      {hasCoachDetails(profile) && (
        <>
          <View className="flex-row">
            <Button
              fit
              variant="ghost"
              icon={open ? ChevronUp : ChevronDown}
              label={t(open ? "hideProfile" : "showProfile")}
              onPress={() => setOpen(!open)}
            />
          </View>
          {open && <About profile={profile} />}
        </>
      )}
    </View>
  );
}

function About({ profile }: { profile: NonNullable<Coach["profile"]> }) {
  const where = useCoachWhere(profile);
  return (
    <>
      {where !== "" && <Text className="text-sm text-muted-foreground">{where}</Text>}
      <CoachDetails profile={profile} />
    </>
  );
}

function LeaveSheet({
  coach,
  onClose,
  onLeft,
}: {
  coach: Coach;
  onClose: () => void;
  onLeft: () => void;
}) {
  const t = useTranslations("CoachSection");
  const { account } = useAccount();
  const [step, setStep] = useState<"idle" | "ending" | "failed">("idle");
  const ending = step === "ending";
  // Stays open while stopping, so a failure is never hidden.
  const close = () => {
    if (!ending) onClose();
  };
  async function leave() {
    setStep("ending");
    if (await leaveCoach(account.id, coach.coachId)) onLeft();
    else setStep("failed");
  }
  return (
    <Sheet
      title={t("endConfirm", { name: coach.name || t("unnamed") })}
      description={t("endExplain")}
      closeLabel={t("close")}
      onClose={close}
    >
      {step === "failed" && <FieldError>{t("endFailed")}</FieldError>}
      <View className="flex-row gap-3">
        <Button
          variant="danger"
          label={t(ending ? "ending" : "endConfirmButton")}
          disabled={ending}
          onPress={() => void leave()}
        />
        <Button label={t("keep")} disabled={ending} onPress={close} />
      </View>
    </Sheet>
  );
}
