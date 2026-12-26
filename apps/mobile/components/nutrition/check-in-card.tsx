import { CHECK_IN_RESULTS } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { answerCheckIn, useCheckIn } from "../../lib/food";
import { Choices } from "../choices";
import { useColors } from "../colors";
import { SUMMARY_CARD } from "../summary";
import { SyncLine } from "./sync-line";

/** The check-in level (PRD §12.3): one tap for how eating went, and one for protein. */
export function CheckInCard({ clientId, today }: { clientId: string; today: string }) {
  const t = useTranslations("Nutrition");
  const colors = useColors();
  const checkIn = useCheckIn(clientId, today);
  const protein = checkIn?.proteinHit === true;
  return (
    <View className={`w-full max-w-xl gap-4 ${SUMMARY_CARD}`}>
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-lg font-semibold text-card-foreground">
          {t("checkInTitle")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("checkInBody")}</Text>
      </View>
      <Choices
        filled
        label={t("checkInLabel")}
        options={CHECK_IN_RESULTS.map((result) => ({
          value: result,
          label: t(`checkIn_${result}`),
        }))}
        value={checkIn?.result ?? null}
        // A second tap takes the answer back.
        onChange={(result) =>
          answerCheckIn(clientId, today, { result: result === checkIn?.result ? null : result })
        }
      />
      <Press
        accessibilityRole="checkbox"
        accessibilityState={{ checked: protein }}
        onPress={() => answerCheckIn(clientId, today, { proteinHit: protein ? null : true })}
        className={`min-h-14 flex-row items-center justify-center gap-2 rounded-2xl px-4 py-3 active:opacity-80 ${
          protein ? "bg-foreground" : "bg-surface-raised"
        }`}
      >
        <Check
          size={20}
          color={colors[protein ? "background" : "muted-foreground"]}
          opacity={protein ? 1 : 0.4}
        />
        <Text
          className={`text-base font-semibold ${protein ? "text-background" : "text-muted-foreground"}`}
        >
          {t("checkInProtein")}
        </Text>
      </Press>
      {checkIn && <SyncLine clientId={clientId} />}
    </View>
  );
}
