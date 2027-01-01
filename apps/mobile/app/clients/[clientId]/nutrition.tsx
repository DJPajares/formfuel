import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Text } from "../../../components/text";
import { useTranslations } from "use-intl";
import { Button } from "../../../components/button";
import { FoodWeek } from "../../../components/clients/food-week";
import { LevelPicker } from "../../../components/clients/level-picker";
import { MealPicks } from "../../../components/clients/meal-picks";
import { TargetForm } from "../../../components/clients/target-form";
import { useColors } from "../../../components/colors";
import { ClientTitle } from "../../../components/clients/client-title";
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
      <ClientTitle clientId={clientId} name={name} title={t("title")} />
      {data ? (
        <View className="gap-8">
          <Editor key={clientId} clientId={clientId} self={self} today={today} loaded={data} />
        </View>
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
      <LevelPicker clientId={clientId} self={self} level={level} onChange={setLevel} />
      {level !== "check_in" && (
        <MealPicks
          clientId={clientId}
          self={self}
          level={level}
          picks={picks}
          onChange={setPicks}
        />
      )}
      <FoodWeek clientId={clientId} today={today} />
      <TargetForm clientId={clientId} today={today} loaded={loaded} />
    </>
  );
}
