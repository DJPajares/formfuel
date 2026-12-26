import { toDisplayLoad } from "@formfuel/shared";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import type { ClientDigest } from "../../lib/clients";
import { calendarDate } from "../../lib/dates";
import { useWords } from "../live/words";
import { Sheet, SheetBody } from "../sheet";
import { StatTile } from "../stat";
import { type Notice, NoticeBar } from "../notice-bar";
import { useNoteReply } from "./note-reply";
import { PainFlags } from "./pain-flags";

// The parts of a client's week in full, each in a sheet over the overview.

type Pr = ClientDigest["prs"][number];
type Props = { digest: ClientDigest; onClose: () => void };

function useDay() {
  const format = useFormatter();
  return (localDate: string) =>
    format.dateTime(calendarDate(localDate), {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
}

/** How a record reads, in the coach's own unit. */
export function usePrWords() {
  const t = useTranslations("Digest");
  const format = useFormatter();
  const { me } = useAccount();
  const unit = me.data?.unitPreference ?? "kg";
  const { load } = useWords(unit);
  const set = (pr: Pr) =>
    pr.loadKg === 0
      ? t("prDetailBodyweight", { reps: pr.reps })
      : t("prDetailSet", { reps: pr.reps, load: load(pr.loadKg) });
  return {
    set,
    value: (pr: Pr) => (pr.kind === "reps" ? set(pr) : load(pr.value)),
    previous: (pr: Pr) => (pr.kind === "reps" ? format.number(pr.previous) : load(pr.previous)),
    /** Null when it rounds to nothing. */
    delta: (pr: Pr) => {
      const more = pr.value - pr.previous;
      if (pr.kind === "reps") {
        return Math.round(more) > 0 ? t("prDeltaReps", { delta: Math.round(more) }) : null;
      }
      return more > 0 && toDisplayLoad(more, unit) > 0
        ? t("prDeltaLoad", { delta: load(more) })
        : null;
    },
  };
}

function Card({ children }: { children: ReactNode }) {
  return (
    <View accessible className="gap-1 rounded-4xl bg-card p-4">
      {children}
    </View>
  );
}

export function WorkoutsSheet({ digest, onClose }: Props) {
  const t = useTranslations("Digest");
  const tSessions = useTranslations("ClientSessions");
  const day = useDay();
  return (
    <Sheet title={t("workouts")} closeLabel={t("close")} onClose={onClose}>
      <SheetBody>
        {digest.workouts.length === 0 && (
          <Text className="text-base text-muted-foreground">{t("workoutsEmptyBody")}</Text>
        )}
        {digest.workouts.map((workout) => {
          const { readinessEnergy: energy, readinessSoreness: soreness } = workout;
          const how = [
            energy !== null && t("energyShort", { value: energy }),
            soreness !== null && t("sorenessShort", { value: soreness }),
          ].filter(Boolean);
          return (
            <Card key={workout.id}>
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-sm font-semibold text-muted-foreground">
                  {day(workout.localDate)}
                </Text>
                <Text
                  className={`text-sm font-semibold ${workout.completed ? "text-success" : "text-warning"}`}
                >
                  {t(workout.completed ? "completedBadge" : "inProgressBadge")}
                </Text>
              </View>
              <Text className="text-base font-semibold text-card-foreground">
                {workout.title ?? tSessions("untitled")}
              </Text>
              {how.length > 0 && (
                <Text className="text-sm text-muted-foreground">{how.join(" · ")}</Text>
              )}
              {workout.prCount > 0 && (
                <Text className="text-sm font-semibold text-pr">
                  {t("prBadge", { count: workout.prCount })}
                </Text>
              )}
              {workout.painFlags > 0 && (
                <Text className="text-sm font-semibold text-danger">
                  {t("careNoteBadge", { count: workout.painFlags })}
                </Text>
              )}
            </Card>
          );
        })}
        {digest.missed.map((entry) => (
          <Card key={entry.id}>
            <View className="flex-row items-center justify-between gap-2">
              <Text className="text-sm font-semibold text-muted-foreground">
                {day(entry.localDate)}
              </Text>
              <Text className="text-sm font-semibold text-warning">{t("missedBadge")}</Text>
            </View>
            <Text className="text-base font-semibold text-card-foreground">{entry.title}</Text>
          </Card>
        ))}
      </SheetBody>
    </Sheet>
  );
}

const KINDS = { load: "prKindLoad", e1rm: "prKindE1rm", reps: "prKindReps" } as const;

export function PrsSheet({ digest: { prs }, onClose }: Props) {
  const t = useTranslations("Digest");
  const words = usePrWords();
  const day = useDay();
  return (
    <Sheet title={t("bests")} closeLabel={t("close")} onClose={onClose}>
      <SheetBody>
        {prs.length === 0 && (
          <Text className="text-base text-muted-foreground">{t("prsEmptyBody")}</Text>
        )}
        {prs.map((pr) => {
          const delta = words.delta(pr);
          return (
            <Card key={`${pr.sessionId}:${pr.exerciseId}:${pr.kind}:${pr.loadKg}`}>
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-sm font-semibold text-pr">{t(KINDS[pr.kind])}</Text>
                <Text className="text-sm text-muted-foreground">{day(pr.localDate)}</Text>
              </View>
              <Text className="text-base font-semibold text-card-foreground">
                {pr.exerciseName}
              </Text>
              <View className="flex-row flex-wrap items-baseline gap-x-2">
                <Text className="text-xl font-bold text-card-foreground">{words.value(pr)}</Text>
                {delta && <Text className="text-sm font-semibold text-success">{delta}</Text>}
              </View>
              <Text className="text-sm text-muted-foreground">
                {[
                  pr.kind !== "reps" && words.set(pr),
                  t("prPrevious", { value: words.previous(pr) }),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </Card>
          );
        })}
      </SheetBody>
    </Sheet>
  );
}

export function CareSheet({
  clientId,
  digest: { flags, painFlags },
  acknowledge,
  setReviewed,
  onClose,
}: Props & {
  clientId: string;
  acknowledge: (noteId: string) => Promise<void>;
  /** A flag was answered, or its answer taken back. */
  setReviewed: (noteId: string, reviewed: boolean) => void;
}) {
  const t = useTranslations("Digest");
  const tReply = useTranslations("NoteReply");
  const { account } = useAccount();
  const [notice, setNotice] = useState<Notice | null>(null);
  const reply = useNoteReply({ clientId, setNotice, onReviewed: setReviewed });
  if (reply.form) {
    return (
      <Sheet
        title={tReply("title")}
        back={{ label: tReply("back"), onPress: reply.close }}
        closeLabel={t("close")}
        onClose={onClose}
      >
        {reply.form}
      </Sheet>
    );
  }
  return (
    <Sheet title={t("careFlags")} closeLabel={t("close")} onClose={onClose}>
      <SheetBody>
        {flags.length > 0 ? (
          <PainFlags
            flags={flags}
            acknowledge={acknowledge}
            onReply={
              clientId === account.id
                ? undefined
                : (flag) =>
                    reply.review.openFor({
                      id: flag.id,
                      kind: "pain",
                      body: flag.body,
                      reply: null,
                    })
            }
          />
        ) : (
          <Text className="text-base text-muted-foreground">
            {painFlags.total > 0
              ? t("careHistoricalSummary", { count: painFlags.total })
              : t("careEmptyBody")}
          </Text>
        )}
      </SheetBody>
      {notice && <NoticeBar raised notice={notice} onDismiss={() => setNotice(null)} />}
    </Sheet>
  );
}

export function ReadinessSheet({ digest, onClose }: Props) {
  const t = useTranslations("Digest");
  const tHub = useTranslations("ClientHub");
  const format = useFormatter();
  const { readiness, previousReadiness: before, foodLogDays } = digest;
  const change = (now: number | null, last: number | null) =>
    now !== null && last !== null
      ? t("vsLastWeek", {
          delta: format.number(now - last, {
            signDisplay: "exceptZero",
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }),
        })
      : null;
  const average = (title: string, now: number | null, last: number | null) => {
    const delta = change(now, last);
    return (
      <View accessible className="flex-1 gap-1 rounded-xl bg-surface p-3">
        <Text className="text-sm text-muted-foreground">{title}</Text>
        <Text className="text-xl font-bold text-foreground">
          {now === null
            ? tHub("none")
            : tHub("outOfFive", { value: format.number(now, { maximumFractionDigits: 1 }) })}
        </Text>
        {delta && <Text className="text-sm text-muted-foreground">{delta}</Text>}
      </View>
    );
  };
  return (
    <Sheet
      title={t("readinessFuel")}
      description={
        readiness.checks === 0
          ? t("noReadiness")
          : t("readinessPageSubtitle", { checks: readiness.checks })
      }
      closeLabel={t("close")}
      onClose={onClose}
    >
      <SheetBody>
        {readiness.checks > 0 && (
          <>
            <View className="flex-row gap-2">
              {average(t("energyAvgTitle"), readiness.energy, before.energy)}
              {average(t("sorenessAvgTitle"), readiness.soreness, before.soreness)}
            </View>
            <Text className="text-sm text-muted-foreground">{t("readinessScale")}</Text>
          </>
        )}
        <StatTile label={t("fuelConsistencyTitle")} value={t("ofDays", { days: foodLogDays })} />
        <Text className="text-sm text-muted-foreground">{t("fuelConsistencySubtitle")}</Text>
      </SheetBody>
    </Sheet>
  );
}
