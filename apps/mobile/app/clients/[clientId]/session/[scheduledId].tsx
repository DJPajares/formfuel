import { estimateDayMinutes, hardSetCount, type PlanDayDraft } from "@formfuel/shared";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Text } from "../../../../components/text";
import { useTranslations } from "use-intl";
import { LoadState } from "../../../../components/calendar/load-state";
import { useShortDate } from "../../../../components/calendar/words";
import { LeaveSheet, SaveStatus, SaveWarning } from "../../../../components/editor/save-status";
import { TitleFields } from "../../../../components/editor/title-fields";
import { WorkoutEditor } from "../../../../components/editor/workout-editor";
import { BackLink, PageTitle } from "../../../../components/page-title";
import { Screen } from "../../../../components/screen";
import { useAccount } from "../../../../lib/account";
import type { SaveResult } from "../../../../lib/autosave";
import { type Library, useUnit } from "../../../../lib/exercises";
import { sameWorkout, saveSession, useCalendarSession } from "../../../../lib/session";
import { useAutosave } from "../../../../lib/use-autosave";

type Params = { clientId: string; scheduledId: string };

/** One workout on a client's calendar, edited on its own by the coach who plans it (PRD §8.3). */
const calendarOf = (clientId: string) =>
  ({ pathname: "/clients/[clientId]/calendar", params: { clientId } }) as const;

export default function SessionScreen() {
  const params = useLocalSearchParams<Params>();
  return <CalendarSession key={params.scheduledId} {...params} />;
}

function CalendarSession({ clientId, scheduledId }: Params) {
  const t = useTranslations("Session");
  const shortDate = useShortDate();
  const session = useCalendarSession(clientId, scheduledId);
  // Found out while saving: the client started it, or it is gone.
  const [ended, setEnded] = useState<"locked" | "missing" | null>(null);
  const { data } = session;
  if (!data || data.locked || ended) {
    return (
      <Screen>
        <BackLink label={t("back")} to={calendarOf(clientId)} />
        <PageTitle title={data?.day.title ?? t("title")} />
        {data === undefined ? (
          <LoadState answer={session} error={t("loadFailed")} />
        ) : (
          <Text accessibilityLiveRegion="polite" className="text-base text-muted-foreground">
            {t(data === null || ended === "missing" ? "missing" : "locked")}
          </Text>
        )}
      </Screen>
    );
  }
  return (
    <Editor
      clientId={clientId}
      scheduledId={scheduledId}
      initial={data.day}
      askedAt={data.askedAt}
      library={data.library}
      date={shortDate(data.localDate)}
      onEnded={setEnded}
    />
  );
}

function Editor({
  clientId,
  scheduledId,
  initial,
  askedAt,
  library,
  date,
  onEnded,
}: Params & {
  /** The newest copy from the server. */
  initial: PlanDayDraft;
  askedAt: number;
  library: Library;
  date: string;
  onEnded: (why: "locked" | "missing") => void;
}) {
  const t = useTranslations("Session");
  const tPlan = useTranslations("Plan");
  const tEditor = useTranslations("Editor");
  const unit = useUnit();
  const { account, overview } = useAccount();
  const accountId = account.id;
  const { renew } = overview;
  const send = useCallback(
    async (draft: PlanDayDraft): Promise<SaveResult> => {
      const result = await saveSession(accountId, clientId, scheduledId, draft);
      if (result === "locked" || result === "missing") {
        onEnded(result);
        return "closed";
      }
      // Their own Today shows it, in solo mode.
      if (result === "saved" && clientId === accountId) void renew();
      return result;
    },
    [accountId, clientId, scheduledId, onEnded, renew],
  );
  const autosave = useAutosave(initial, send);
  const { value: draft, state, version, change, retry, adopt, leaving } = autosave;
  // It was changed elsewhere, such as on the web, while this was open.
  const newest = useRef(draft);
  useEffect(() => {
    newest.current = draft;
  }, [draft]);
  useEffect(() => {
    if (!sameWorkout(newest.current, initial)) adopt(initial, askedAt);
  }, [initial, askedAt, adopt]);
  return (
    <>
      <WorkoutEditor
        key={version}
        header={
          <>
            <View className="flex-row items-center justify-between gap-2">
              <BackLink label={t("back")} to={calendarOf(clientId)} />
              <SaveStatus state={state} />
            </View>
            <View>
              <Text className="text-sm font-semibold text-primary">{date}</Text>
              <TitleFields
                large
                title={draft.title}
                description={draft.description}
                words={{
                  title: t("titleLabel"),
                  description: t("descriptionLabel"),
                  rename: tPlan("renameWorkout", { title: draft.title.trim() || t("title") }),
                  describe: tPlan("addWorkoutNote"),
                }}
                between={
                  <Text className="text-sm text-muted-foreground">
                    {tEditor("stats", {
                      exercises: draft.exercises.length,
                      sets: hardSetCount(draft.exercises),
                      minutes: estimateDayMinutes(draft.exercises),
                    })}
                  </Text>
                }
                onTitle={(title) => change((day) => ({ ...day, title }))}
                onDescription={(description) => change((day) => ({ ...day, description }))}
              />
              <Text className="mt-1 text-sm text-muted-foreground">{t("onlyThisDate")}</Text>
            </View>
          </>
        }
        warning={<SaveWarning state={state} onRetry={() => void retry()} />}
        exercises={draft.exercises}
        library={library}
        unit={unit}
        clientId={clientId}
        update={(updater) => change((day) => ({ ...day, exercises: updater(day.exercises) }))}
      />
      {leaving && <LeaveSheet state={state} onStay={leaving.stay} onLeave={leaving.drop} />}
    </>
  );
}
