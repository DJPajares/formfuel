import { inviteTokenFrom } from "@formfuel/shared";
import { router } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Press } from "../components/press";
import { Button, IconButton } from "../components/button";
import { Avatar } from "../components/clients/avatar";
import { CoachDetails, useCoachWhere } from "../components/coach-details";
import { Field, FieldError } from "../components/field";
import { Screen } from "../components/screen";
import { Section } from "../components/section";
import { useAccount } from "../lib/account";
import { type CoachProfile, hasCoachDetails } from "../lib/coaches";
import { type Accepted, acceptInvite, type Invitation, lookUpInvite } from "../lib/invite";

/** Entering a coach's invite code or link, then who it is from and what they will see (PRD §14, §20.3). */
export default function InviteScreen() {
  const t = useTranslations("AcceptInvite");
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  return (
    <Screen>
      <View className="flex-row items-center gap-2">
        <IconButton
          icon={ChevronLeft}
          label={t("back")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        />
        <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
      </View>
      {invitation ? (
        <Accept
          invitation={invitation}
          onUnavailable={() => {
            setInvitation(null);
            setUnavailable(true);
          }}
        />
      ) : (
        <EnterCode usedUp={unavailable} onFound={setInvitation} />
      )}
    </Screen>
  );
}

function EnterCode({
  usedUp,
  onFound,
}: {
  /** The invite was fine a moment ago, but no longer. */
  usedUp: boolean;
  onFound: (invitation: Invitation) => void;
}) {
  const t = useTranslations("AcceptInvite");
  const { account } = useAccount();
  const [text, setText] = useState("");
  const [step, setStep] = useState<"idle" | "checking" | "missing" | "unavailable" | "failed">(
    usedUp ? "unavailable" : "idle",
  );
  const checking = step === "checking";

  async function check() {
    if (checking) return;
    const token = inviteTokenFrom(text);
    if (!token) return setStep("missing");
    setStep("checking");
    const found = await lookUpInvite(account.id, token);
    if (typeof found === "string") setStep(found);
    else onFound(found);
  }

  return (
    <Section title={t("enterTitle")} body={t("enterBody")}>
      <View className="flex-row">
        <Field
          label={t("codeLabel")}
          value={text}
          editable={!checking}
          invalid={step === "missing" || step === "unavailable"}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect={false}
          returnKeyType="done"
          onChangeText={setText}
          onSubmitEditing={() => void check()}
        />
      </View>
      {(step === "missing" || step === "unavailable" || step === "failed") && (
        <FieldError>{t(`${step}Body`)}</FieldError>
      )}
      <View className="flex-row">
        <Button
          label={t(checking ? "checking" : "check")}
          disabled={checking}
          onPress={() => void check()}
        />
      </View>
    </Section>
  );
}

function Accept({
  invitation: { token, coachName, coachProfile },
  onUnavailable,
}: {
  invitation: Invitation;
  onUnavailable: () => void;
}) {
  const t = useTranslations("AcceptInvite");
  const { account, me, overview, openView } = useAccount();
  const [step, setStep] = useState<"idle" | "accepting" | Exclude<Accepted, "accepted">>("idle");
  // For someone who already trains with a plan: start with the new coach now, or keep it.
  const [trainNow, setTrainNow] = useState(true);
  const coach = coachName || t("someone");
  const hasPlan = (me.data?.trainingWith ?? null) !== null;
  const name = me.data?.displayName;

  async function accept() {
    setStep("accepting");
    const result = await acceptInvite(account.id, token, trainNow);
    if (result === "unavailable") return onUnavailable();
    if (result !== "accepted") return setStep(result);
    // Their new role first, so the client's screens are there to open.
    await Promise.all([me.renew(), overview.renew()]);
    openView("client");
  }

  return (
    <>
      <Text className="text-xl font-semibold text-foreground">
        {coachName ? t("heading", { coach: coachName }) : t("headingUnnamed")}
      </Text>
      {coachName && hasCoachDetails(coachProfile) && (
        <CoachCard name={coachName} profile={coachProfile} />
      )}
      <Section title={t("seesTitle", { coach })}>
        {(["seesPlan", "seesReadiness", "seesNutrition", "seesHistory"] as const).map((key) => (
          <View key={key} className="flex-row gap-3">
            <View className="mt-2.5 size-1.5 rounded-full bg-primary" />
            <Text className="flex-1 text-base text-card-foreground">{t(key)}</Text>
          </View>
        ))}
        <Text className="text-base text-muted-foreground">{t("notSees")}</Text>
        <Text className="text-base text-muted-foreground">{t("endAnyTime")}</Text>
      </Section>
      {hasPlan && (
        <View accessibilityRole="radiogroup" accessibilityLabel={t("whenTitle")} className="gap-3">
          <Text className="text-lg font-semibold text-foreground">{t("whenTitle")}</Text>
          {[
            { now: true, title: t("startNow", { coach }), body: t("startNowBody") },
            { now: false, title: t("startLater"), body: t("startLaterBody", { coach }) },
          ].map(({ now, title, body }) => (
            <Press
              key={title}
              accessibilityRole="radio"
              accessibilityState={{ checked: trainNow === now }}
              onPress={() => setTrainNow(now)}
              className={`gap-1 rounded-2xl border p-4 active:opacity-80 ${
                trainNow === now ? "border-primary bg-primary/15" : "border-border"
              }`}
            >
              <Text className="text-base font-semibold text-foreground">{title}</Text>
              <Text className="text-sm text-muted-foreground">{body}</Text>
            </Press>
          ))}
        </View>
      )}
      <Text className="text-sm text-muted-foreground">
        {name ? t("signedInAs", { name, coach }) : t("signedInUnnamed", { coach })}
      </Text>
      {step === "failed" && <FieldError>{t("acceptFailed")}</FieldError>}
      {(step === "ownInvite" || step === "alreadyCoached") && <FieldError>{t(step)}</FieldError>}
      <View className="flex-row">
        <Button
          label={t(
            step === "accepting" ? "accepting" : hasPlan && !trainNow ? "acceptLater" : "accept",
          )}
          disabled={step !== "idle" && step !== "failed"}
          onPress={() => void accept()}
        />
      </View>
    </>
  );
}

function CoachCard({ name, profile }: { name: string; profile: CoachProfile }) {
  const where = useCoachWhere(profile);
  return (
    <View className="gap-4 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-center gap-3">
        <Avatar name={name} large />
        <View className="flex-1 gap-0.5">
          <Text className="text-lg font-semibold text-card-foreground">{name}</Text>
          {profile.headline && (
            <Text className="text-base text-card-foreground">{profile.headline}</Text>
          )}
          {where !== "" && <Text className="text-sm text-muted-foreground">{where}</Text>}
        </View>
      </View>
      <CoachDetails profile={profile} />
    </View>
  );
}
