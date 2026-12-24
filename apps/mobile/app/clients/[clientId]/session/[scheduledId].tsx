import {
  DESCRIPTION_MAX,
  estimateDayMinutes,
  hardSetCount,
  type PlanDayDraft,
} from "@formfuel/shared";
import { router, useLocalSearchParams } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { IconButton } from "../../../../components/button";
import { LoadState } from "../../../../components/calendar/load-state";
import { useShortDate } from "../../../../components/calendar/words";
import { LeaveSheet, SaveStatus, SaveWarning } from "../../../../components/editor/save-status";
import { WorkoutEditor } from "../../../../components/editor/workout-editor";
import { INPUT } from "../../../../components/field";
import { Screen } from "../../../../components/screen";
import { useAccount } from "../../../../lib/account";
import type { SaveResult } from "../../../../lib/autosave";
import { type Library, useUnit } from "../../../../lib/exercises";
import { sameWorkout, saveSession, useCalendarSession } from "../../../../lib/session";
import { useAutosave } from "../../../../lib/use-autosave";

type Params = { clientId: string; scheduledId: string };

/** One workout on a client's calendar, edited on its own by the coach who plans it (PRD §8.3). */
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
  const back = (
    <IconButton
      icon={ChevronLeft}
      label={t("back")}
      onPress={() =>
        router.canGoBack()
          ? router.back()
          : router.replace({ pathname: "/clients/[clientId]/calendar", params: { clientId } })
      }
    />
  );
  if (!data || data.locked || ended) {
    return (
      <Screen>
        <View className="flex-row items-center gap-2">
          {back}
          <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-foreground">
            {data?.day.title ?? t("title")}
          </Text>
        </View>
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
      back={back}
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
  back,
  onEnded,
}: Params & {
  /** The newest copy from the server. */
  initial: PlanDayDraft;
  askedAt: number;
  library: Library;
  date: string;
  back: ReactNode;
  onEnded: (why: "locked" | "missing") => void;
}) {
  const t = useTranslations("Session");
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
            <View className="flex-row items-center gap-2">
              {back}
              <Text accessibilityRole="header" className="flex-1 text-lg font-bold text-foreground">
                {date}
              </Text>
              <SaveStatus state={state} />
            </View>
            <View className="gap-2">
              <TextInput
                accessibilityLabel={t("titleLabel")}
                placeholder={t("titleLabel")}
                value={draft.title}
                maxLength={120}
                returnKeyType="done"
                onChangeText={(title) => change((day) => ({ ...day, title }))}
                className={`${INPUT} py-3 text-xl font-bold ${
                  draft.title.trim() ? "" : "border-danger"
                }`}
              />
              <TextInput
                accessibilityLabel={t("descriptionLabel")}
                placeholder={t("descriptionLabel")}
                value={draft.description}
                maxLength={DESCRIPTION_MAX}
                multiline
                onChangeText={(description) => change((day) => ({ ...day, description }))}
                className={`${INPUT} py-3`}
              />
              <Text className="text-sm text-muted-foreground">
                {tEditor("stats", {
                  exercises: draft.exercises.length,
                  sets: hardSetCount(draft.exercises),
                  minutes: estimateDayMinutes(draft.exercises),
                })}
              </Text>
              <Text className="text-sm text-muted-foreground">{t("onlyThisDate")}</Text>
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
