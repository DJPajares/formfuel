import type { PlanDraft } from "@formfuel/shared";
import { router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { IconButton } from "../../../components/button";
import { LoadState } from "../../../components/calendar/load-state";
import { useColors } from "../../../components/colors";
import { LeaveSheet } from "../../../components/editor/save-status";
import type { Notice } from "../../../components/notice-bar";
import { PlanContext } from "../../../components/plans/plan-context";
import { Screen } from "../../../components/screen";
import { useAccount } from "../../../lib/account";
import type { SaveResult } from "../../../lib/autosave";
import type { Library } from "../../../lib/exercises";
import { samePlan, savePlan, usePlan, withKnownDays } from "../../../lib/plans";
import { useAutosave } from "../../../lib/use-autosave";

/** One plan, open to edit: its own page, and a page for each of its workouts (PRD §6.1). */
export default function PlanLayout() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return <OpenPlan key={planId} planId={planId} />;
}

function OpenPlan({ planId }: { planId: string }) {
  const t = useTranslations("Plan");
  const answer = usePlan(planId);
  // Found out while saving.
  const [gone, setGone] = useState(false);
  const onGone = useCallback(() => setGone(true), []);
  const { data, refresh } = answer;
  // Also on coming back to it: it may have changed elsewhere.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  if (!data || gone) {
    return (
      <Screen>
        <View className="flex-row items-center gap-2">
          <IconButton
            icon={ChevronLeft}
            label={t("back")}
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/plans"))}
          />
          <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-foreground">
            {t("heading")}
          </Text>
        </View>
        {data === undefined ? (
          <LoadState answer={answer} error={t("loadFailed")} />
        ) : (
          <Text accessibilityLiveRegion="polite" className="text-base text-muted-foreground">
            {t("missing")}
          </Text>
        )}
      </Screen>
    );
  }
  return (
    <Editor initial={data.plan} askedAt={data.askedAt} library={data.library} onGone={onGone} />
  );
}

function Editor({
  initial,
  askedAt,
  library,
  onGone,
}: {
  /** The newest copy from the server. */
  initial: PlanDraft;
  askedAt: number;
  library: Library;
  onGone: () => void;
}) {
  const colors = useColors();
  const { account } = useAccount();
  const accountId = account.id;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dayIds] = useState(() => new Map<string, string>());
  const send = useCallback(
    async (draft: PlanDraft): Promise<SaveResult> => {
      const result = await savePlan(accountId, draft, dayIds);
      if (result !== "missing") return result;
      onGone();
      return "closed";
    },
    [accountId, dayIds, onGone],
  );
  const autosave = useAutosave(initial, send);
  const { value: draft, state, version, change, retry, adopt, abandon, leaving } = autosave;
  // It was changed elsewhere, such as on the web, while this was open.
  const newest = useRef(draft);
  useEffect(() => {
    newest.current = draft;
  }, [draft]);
  useEffect(() => {
    if (!samePlan(newest.current, initial)) adopt(withKnownDays(initial, dayIds), askedAt);
  }, [initial, askedAt, adopt, dayIds]);

  const say = useCallback((next: Notice | null) => {
    setNotice(next);
    if (next) AccessibilityInfo.announceForAccessibility(next.text);
  }, []);
  return (
    <PlanContext
      value={{ draft, library, state, version, change, save: retry, abandon, notice, say }}
    >
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      {leaving && <LeaveSheet state={state} onStay={leaving.stay} onLeave={leaving.drop} />}
    </PlanContext>
  );
}
