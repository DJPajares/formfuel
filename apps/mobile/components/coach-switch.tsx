import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Plus from "lucide-react-native/icons/plus";
import { router } from "expo-router";
import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { Press } from "./press";
import { useAccount } from "../lib/account";
import { trainWith, useCoaches } from "../lib/coaches";
import { useOpenWorkout } from "../lib/live";
import { Button } from "./button";
import { Avatar } from "./clients/avatar";
import { useColors } from "./colors";
import { FieldError } from "./field";
import { type Notice, NoticeBar } from "./notice-bar";
import { Sheet, SheetBody } from "./sheet";

/** One plan the client can train with: a coach's, or their own in solo mode. */
type Option = { id: string; name: string; own: boolean };

/**
 * Whose plan fills the client's calendar, for someone with more than one coach, or with a coach and
 * solo mode. Nothing is deleted when they switch, and no coach is told.
 */
export function CoachSwitch() {
  const t = useTranslations("CoachSwitch");
  const colors = useColors();
  const { account, me, overview } = useAccount();
  const { data, renew } = useCoaches();
  const inProgress = useOpenWorkout(account.id) !== null;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Option | null>(null);
  const [step, setStep] = useState<"idle" | "switching" | "failed">("idle");
  const [notice, setNotice] = useState<Notice | null>(null);

  if (!me.data || !data) return null;
  const options: Option[] = data.coaches.map(({ coachId, name }) => ({
    id: coachId,
    name: name || t("unnamedCoach"),
    own: false,
  }));
  if (me.data.isCoach && me.data.selfCoached) {
    options.push({ id: account.id, name: t("ownPlan"), own: true });
  }
  const current = options.find(({ id }) => id === data.trainingWith);
  if (options.length < 2 || !current) return null;
  const switching = step === "switching";
  const close = () => {
    // Stays open while switching, so a failure is never hidden.
    if (!switching) setOpen(false);
  };

  async function choose(option: Option, previous: Option) {
    setStep("switching");
    if (!(await trainWith(account.id, option.id))) return setStep("failed");
    await switched(option, () => void undo(previous));
  }

  /** Back to the one before. The sheet is closed by now, so a failure shows as a notice. */
  async function undo(previous: Option) {
    setNotice(null);
    if (await trainWith(account.id, previous.id)) return switched(previous);
    const text = t("undoFailed");
    AccessibilityInfo.announceForAccessibility(text);
    setNotice({ text, undo: () => void undo(previous) });
  }

  async function switched(option: Option, back?: () => void) {
    await Promise.all([renew(), me.renew(), overview.renew()]);
    setStep("idle");
    setOpen(false);
    const text = option.own ? t("switchedOwn") : t("switched", { name: option.name });
    AccessibilityInfo.announceForAccessibility(text);
    setNotice({ text, undo: back });
  }
  const start = () => {
    setNotice(null);
    setPending(null);
    setStep("idle");
    setOpen(true);
  };

  return (
    <>
      <Press
        accessibilityRole="button"
        accessibilityLabel={t("trigger", { name: current.name })}
        onPress={start}
        className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-3 active:opacity-80"
      >
        <Avatar name={current.own ? me.data.displayName : current.name} />
        <View className="flex-1">
          <Text className="text-sm text-muted-foreground">{t("trainingWith")}</Text>
          <Text numberOfLines={1} className="text-base font-semibold text-card-foreground">
            {current.name}
          </Text>
        </View>
        <ChevronDown size={20} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
      </Press>
      {notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
      {open &&
        (pending ? (
          <Sheet
            title={t("confirmTitle", { name: pending.name })}
            description={
              pending.own ? t("confirmBodyOwn") : t("confirmBodyCoach", { name: pending.name })
            }
            closeLabel={t("close")}
            onClose={close}
          >
            {step === "failed" && <FieldError>{t("failed")}</FieldError>}
            <View className="flex-row gap-3">
              <Button
                variant="outline"
                label={t("cancel")}
                disabled={switching}
                onPress={() => {
                  setPending(null);
                  setStep("idle");
                }}
              />
              <Button
                label={t(switching ? "switching" : "switch")}
                disabled={switching}
                onPress={() => void choose(pending, current)}
              />
            </View>
          </Sheet>
        ) : (
          <Sheet
            title={t("heading")}
            description={inProgress ? t("inProgress") : undefined}
            closeLabel={t("close")}
            onClose={close}
          >
            <SheetBody>
              {options.map((option) => {
                const active = option.id === current.id;
                const blocked = inProgress && !active;
                return (
                  <Press
                    key={option.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active, disabled: blocked }}
                    disabled={blocked}
                    onPress={() => (active ? close() : setPending(option))}
                    className={`flex-row items-center gap-3 rounded-2xl border p-3 active:opacity-80 ${
                      active ? "border-primary bg-primary/15" : "border-border"
                    } ${blocked ? "opacity-50" : ""}`}
                  >
                    <Avatar name={option.own ? (me.data?.displayName ?? "") : option.name} />
                    <View className="flex-1">
                      <Text className="text-base font-semibold text-foreground">
                        {option.own ? t("you") : option.name}
                      </Text>
                      <Text className="text-sm text-muted-foreground">
                        {t(active ? "active" : option.own ? "ownPlan" : "coach")}
                      </Text>
                    </View>
                    {active && <Check size={20} color={colors.primary} style={{ flexShrink: 0 }} />}
                  </Press>
                );
              })}
            </SheetBody>
            <View className="flex-row">
              <Button
                variant="ghost"
                icon={Plus}
                label={t("manage")}
                onPress={() => {
                  close();
                  router.navigate("/profile");
                }}
              />
            </View>
          </Sheet>
        ))}
    </>
  );
}
