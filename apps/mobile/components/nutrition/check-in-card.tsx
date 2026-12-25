import { CHECK_IN_RESULTS } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import { Text } from "react-native";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { answerCheckIn, useCheckIn } from "../../lib/food";
import { Choices } from "../choices";
import { useColors } from "../colors";
import { Section } from "../section";
import { SyncLine } from "./sync-line";

/** The check-in level (PRD §12.3): one tap for how eating went, and one for protein. */
export function CheckInCard({ clientId, today }: { clientId: string; today: string }) {
  const t = useTranslations("Nutrition");
  const colors = useColors();
  const checkIn = useCheckIn(clientId, today);
  const protein = checkIn?.proteinHit === true;
  return (
    <Section title={t("checkInTitle")} body={t("checkInBody")}>
      <Choices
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
        className={`min-h-14 flex-row items-center justify-center gap-2 rounded-xl border px-4 py-3 active:opacity-80 ${
          protein ? "border-primary bg-primary/15" : "border-border"
        }`}
      >
        {protein && <Check size={20} color={colors.primary} />}
        <Text
          className={`text-base font-semibold ${protein ? "text-foreground" : "text-muted-foreground"}`}
        >
          {t("checkInProtein")}
        </Text>
      </Press>
      {checkIn && <SyncLine clientId={clientId} />}
    </Section>
  );
}
