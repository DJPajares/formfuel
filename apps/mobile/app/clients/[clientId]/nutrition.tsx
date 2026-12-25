import { router, useLocalSearchParams } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Enter } from "../../../components/motion";
import { Button, IconButton } from "../../../components/button";
import { FoodWeek } from "../../../components/clients/food-week";
import { LevelPicker } from "../../../components/clients/level-picker";
import { MealPicks } from "../../../components/clients/meal-picks";
import { TargetForm } from "../../../components/clients/target-form";
import { useColors } from "../../../components/colors";
import { Screen } from "../../../components/screen";
import { Section } from "../../../components/section";
import { useAccount } from "../../../lib/account";
import { type ClientNutrition, useClientNutrition } from "../../../lib/client-nutrition";
import { savedClient } from "../../../lib/clients";
import { useToday } from "../../../lib/use-today";

/** A client's targets, how they track food, their meal picks and last 7 days (PRD §12). */
export default function ClientNutritionScreen() {
  const t = useTranslations("CoachNutrition");
  const tClients = useTranslations("Clients");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { account } = useAccount();
  const { clientId } = useLocalSearchParams<{ clientId: string }>();
  const today = useToday();
  const { data, failed, refresh } = useClientNutrition(clientId, today);
  const self = clientId === account.id;
  const name = self
    ? tClients("you")
    : savedClient(account.id, clientId)?.name || tClients("unnamed");
  return (
    <Screen>
      <View className="flex-row items-center gap-2">
        <IconButton
          icon={ChevronLeft}
          label={tClients("backTo", { name })}
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace({ pathname: "/clients/[clientId]", params: { clientId } })
          }
        />
        <View className="flex-1">
          <Text numberOfLines={1} className="text-sm font-medium text-muted-foreground">
            {name}
          </Text>
          <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
            {t("title")}
          </Text>
        </View>
      </View>
      {data ? (
        <Enter className="gap-4">
          <Editor key={clientId} clientId={clientId} self={self} today={today} loaded={data} />
        </Enter>
      ) : data === null ? (
        <Text className="text-base text-muted-foreground">{tClients("notFound")}</Text>
      ) : failed ? (
        <Section title={t("loadFailedTitle")} body={t("loadFailedBody")}>
          <View className="flex-row">
            <Button label={tStates("retry")} onPress={() => void refresh()} />
          </View>
        </Section>
      ) : (
        <ActivityIndicator
          accessibilityLabel={tStates("loading")}
          className="py-16"
          size="large"
          color={colors.primary}
        />
      )}
    </Screen>
  );
}

/** Keeps what the coach typed and chose, so asking the server again never replaces it. */
function Editor({
  clientId,
  self,
  today,
  loaded,
}: {
  clientId: string;
  self: boolean;
  today: string;
  loaded: ClientNutrition;
}) {
  const [level, setLevel] = useState(loaded.level);
  const [picks, setPicks] = useState(loaded.picks);
  return (
    <>
      <TargetForm clientId={clientId} today={today} loaded={loaded} />
      <LevelPicker clientId={clientId} self={self} level={level} onChange={setLevel} />
      {level !== "check_in" && (
        <MealPicks clientId={clientId} self={self} picks={picks} onChange={setPicks} />
      )}
      <FoodWeek clientId={clientId} today={today} />
    </>
  );
}
