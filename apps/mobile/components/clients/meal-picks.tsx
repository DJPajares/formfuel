import {
  FOOD_LIMITS,
  type FoodFields,
  foodFields,
  type FoodNumberField,
  parseFoodFields,
} from "@formfuel/shared";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { addPick, type MealPick, removePick } from "../../lib/client-nutrition";
import { Button, IconButton } from "../button";
import { Field, FieldError } from "../field";
import { useFoodWords } from "../nutrition/words";
import { Part } from "../section";
import { Sheet, SheetBody } from "../sheet";

/** Meals the client sees on their Nutrition screen as one-tap adds (PRD §12.3). */
export function MealPicks({
  clientId,
  self,
  picks,
  onChange,
}: {
  clientId: string;
  self: boolean;
  picks: MealPick[];
  onChange: (change: (picks: MealPick[]) => MealPick[]) => void;
}) {
  const t = useTranslations("CoachNutrition");
  const words = useFoodWords("full");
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
      {picks.map((pick) => (
        <View key={pick.id} className="min-h-14 flex-row items-center gap-3">
          <View className="flex-1">
            <Text className="text-base font-medium text-card-foreground">{pick.name}</Text>
            <Text className="text-sm text-muted-foreground">{words.macros(pick)}</Text>
          </View>
          <Text className="text-sm font-semibold text-card-foreground">
            {words.kcal(pick.kcal)}
          </Text>
          <IconButton
            icon={Trash2}
            label={t("removePick", { name: pick.name })}
            onPress={() => void remove(pick)}
          />
        </View>
      ))}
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
  onAdded,
  onClose,
}: {
  clientId: string;
  onAdded: (pick: MealPick) => void;
  onClose: () => void;
}) {
  const t = useTranslations("CoachNutrition");
  const { account } = useAccount();
  const [fields, setFields] = useState(() => foodFields(null));
  const [bad, setBad] = useState<ReadonlySet<keyof FoodFields>>(new Set());
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => {
    if (!busy) onClose();
  };

  async function add() {
    if (busy) return;
    const result = parseFoodFields(fields);
    const name = fields.name.trim();
    if ("bad" in result || !name) {
      setBad(new Set([...("bad" in result ? result.bad : []), ...(name ? [] : ["name" as const])]));
      return setError("invalid");
    }
    setBusy(true);
    setError(null);
    const added = await addPick(account.id, clientId, { ...result.input, name });
    setBusy(false);
    if (added === "full" || added === "failed") setError(added);
    else onAdded(added);
  }
  const set = (field: keyof FoodFields) => (value: string) => {
    setFields((all) => ({ ...all, [field]: value }));
    setBad((all) => new Set([...all].filter((other) => other !== field)));
  };
  const number = (field: FoodNumberField, label: string) => (
    <Field
      label={label}
      invalid={bad.has(field)}
      value={fields[field]}
      inputMode={field === "kcal" ? "numeric" : "decimal"}
      returnKeyType="done"
      onChangeText={set(field)}
      onSubmitEditing={() => void add()}
    />
  );

  return (
    <Sheet title={t("addPick")} closeLabel={t("close")} onClose={close}>
      <SheetBody>
        <View className="flex-row">
          <Field
            label={t("pickNameLabel")}
            placeholder={t("pickNamePlaceholder")}
            invalid={bad.has("name")}
            maxLength={FOOD_LIMITS.nameMaxLength}
            value={fields.name}
            returnKeyType="done"
            onChangeText={set("name")}
          />
        </View>
        <View className="flex-row">{number("kcal", t("kcalLabel"))}</View>
        <View className="flex-row items-end gap-3">
          {number("proteinG", t("proteinLabel"))}
          {number("carbsG", t("carbsLabel"))}
          {number("fatG", t("fatLabel"))}
        </View>
      </SheetBody>
      {error && <FieldError>{t(ERRORS[error])}</FieldError>}
      <View className="flex-row gap-3">
        <Button variant="outline" label={t("pickCancel")} disabled={busy} onPress={close} />
        <Button label={t("pickSave")} disabled={busy} onPress={() => void add()} />
      </View>
    </Sheet>
  );
}
