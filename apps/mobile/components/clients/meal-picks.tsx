import { type FoodInput, type NutritionLevel } from "@formfuel/shared";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { addPick, type MealPick, removePick } from "../../lib/client-nutrition";
import { Button, IconButton } from "../button";
import { FieldError } from "../field";
import { LogMeal } from "../nutrition/log-meal";
import { useFoodWords } from "../nutrition/words";
import { Part } from "../section";
import { Sheet } from "../sheet";
import { Text } from "../text";

/** Meals the client sees on their Nutrition screen as one-tap adds (PRD §12.3). */
export function MealPicks({
  clientId,
  self,
  level,
  picks,
  onChange,
}: {
  clientId: string;
  self: boolean;
  level: NutritionLevel;
  picks: MealPick[];
  onChange: (change: (picks: MealPick[]) => MealPick[]) => void;
}) {
  const t = useTranslations("CoachNutrition");
  const words = useFoodWords(level);
  const { account } = useAccount();
  const [adding, setAdding] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);

  async function remove(pick: MealPick) {
    const at = picks.indexOf(pick);
    setRemoveFailed(false);
    onChange((all) => all.filter(({ id }) => id !== pick.id));
    if (await removePick(account.id, clientId, pick.id)) return;
    onChange((all) => [...all.slice(0, at), pick, ...all.slice(at)]);
    setRemoveFailed(true);
  }

  return (
    <Part title={t("picksHeading")} body={t(self ? "picksHintSelf" : "picksHint")}>
      {picks.length === 0 && (
        <Text className="text-base text-muted-foreground">{t("picksEmpty")}</Text>
      )}
      {picks.map((pick) => {
        const macros = words.macros(pick);
        return (
          <View key={pick.id} className="min-h-14 flex-row items-center gap-3">
            <View className="flex-1">
              <Text className="text-base font-medium text-card-foreground">{pick.name}</Text>
              {macros && <Text className="text-sm text-muted-foreground">{macros}</Text>}
            </View>
            {level !== "portions" && (
              <Text className="text-sm font-semibold text-card-foreground">
                {words.kcal(pick.kcal)}
              </Text>
            )}
            <IconButton
              icon={Trash2}
              label={t("removePick", { name: pick.name })}
              onPress={() => void remove(pick)}
            />
          </View>
        );
      })}
      {removeFailed && <FieldError>{t("removePickFailed")}</FieldError>}
      <View className="flex-row">
        <Button
          fit
          small
          variant="outline"
          icon={Plus}
          label={t("addPick")}
          onPress={() => setAdding(true)}
        />
      </View>
      {adding && (
        <PickSheet
          clientId={clientId}
          level={level}
          onAdded={(pick) => {
            onChange((all) => [...all, pick]);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </Part>
  );
}

const ERRORS = { invalid: "pickInvalid", full: "pickTooMany", failed: "pickFailed" } as const;

function PickSheet({
  clientId,
  level,
  onAdded,
  onClose,
}: {
  clientId: string;
  level: NutritionLevel;
  onAdded: (pick: MealPick) => void;
  onClose: () => void;
}) {
  const t = useTranslations("CoachNutrition");
  const tNutrition = useTranslations("Nutrition");
  const { account } = useAccount();
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => {
    if (!busy) onClose();
  };

  async function addFromInput(input: FoodInput) {
    if (busy) return;
    const name = input.name?.trim();
    if (!name) {
      setError("invalid");
      return;
    }
    setError(null);
    setBusy(true);
    const saved = await addPick(account.id, clientId, {
      name,
      kcal: input.kcal,
      proteinG: input.proteinG,
      carbsG: input.carbsG,
      fatG: input.fatG,
    });
    setBusy(false);
    if (saved === "full" || saved === "failed") setError(saved);
    else onAdded(saved);
  }

  return (
    <Sheet title={t("addPick")} closeLabel={tNutrition("close")} tall onClose={close}>
      {error && <FieldError>{t(ERRORS[error])}</FieldError>}
      <LogMeal level={level} requireName busy={busy} onLog={(input) => void addFromInput(input)} />
    </Sheet>
  );
}
