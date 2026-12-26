import {
  type FavoriteMealRecord,
  FOOD_LIMITS,
  type NutritionLevel,
  type NutritionMacros,
  sumMacros,
} from "@formfuel/shared";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "../button";
import { useColors } from "../colors";
import { Field, FieldError } from "../field";
import { SheetBody } from "../sheet";
import { MealRow } from "./food-list";
import { useFoodWords } from "./words";

/** The saved meals: tap one to log it. */
export function Favorites({
  level,
  favorites,
  onAdd,
  onDelete,
}: {
  level: NutritionLevel;
  favorites: readonly FavoriteMealRecord[];
  onAdd: (favorite: FavoriteMealRecord) => void;
  onDelete: (favorite: FavoriteMealRecord) => void;
}) {
  const t = useTranslations("Nutrition");
  const colors = useColors();
  const words = useFoodWords(level);
  return (
    <SheetBody>
      {favorites.map((favorite) => {
        const kcal = words.kcal(favorite.kcal);
        const macros = words.macros(favorite);
        return (
          <View key={favorite.id} className="flex-row items-center gap-2">
            <MealRow
              place="sheet"
              label={
                level === "portions"
                  ? t("addQuick", { name: favorite.name })
                  : t("addFavoriteLabel", { name: favorite.name, kcal })
              }
              name={favorite.name}
              detail={level === "portions" ? macros : `${kcal} · ${macros}`}
              onPress={() => onAdd(favorite)}
              end={<Plus size={22} color={colors.primary} />}
            />
            <IconButton
              icon={Trash2}
              label={t("deleteFavoriteLabel", { name: favorite.name })}
              onPress={() => onDelete(favorite)}
            />
          </View>
        );
      })}
    </SheetBody>
  );
}

/** Names a new favorite, made from one entry or a whole day. */
export function SaveFavorite({
  entries,
  name: first,
  onSave,
}: {
  entries: readonly NutritionMacros[];
  name: string;
  onSave: (name: string) => void;
}) {
  const t = useTranslations("Nutrition");
  const [name, setName] = useState(first);
  const [missing, setMissing] = useState(false);
  const totals = sumMacros(entries);
  // One meal is stored within the same limits as one entry.
  const tooLarge =
    totals.kcal > FOOD_LIMITS.kcalMax ||
    Math.max(totals.proteinG, totals.carbsG, totals.fatG) > FOOD_LIMITS.gramsMax;
  const submit = () => {
    if (tooLarge) return;
    if (name.trim()) onSave(name.trim());
    else setMissing(true);
  };
  return (
    <>
      <SheetBody>
        <View className="flex-row">
          <Field
            label={t("favoriteNameLabel")}
            placeholder={t("favoriteNamePlaceholder")}
            maxLength={FOOD_LIMITS.nameMaxLength}
            invalid={missing}
            value={name}
            onChangeText={(value) => {
              setName(value);
              setMissing(false);
            }}
            returnKeyType="done"
            onSubmitEditing={submit}
          />
        </View>
        {missing && <FieldError>{t("favoriteNameRequired")}</FieldError>}
        {tooLarge && <FieldError>{t("favoriteTooLarge")}</FieldError>}
      </SheetBody>
      <View className="flex-row">
        <Button large disabled={tooLarge} label={t("save")} onPress={submit} />
      </View>
    </>
  );
}
