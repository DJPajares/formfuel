import { ActivityIndicator, View } from "react-native";
import { useTranslations } from "use-intl";
import type { Answer } from "../../lib/use-answer";
import { Button } from "../button";
import { useColors } from "../colors";
import { FieldError } from "../field";

/** Part of a sheet that is still loading, or couldn't. */
export function LoadState({
  answer: { failed, refresh },
  error,
}: {
  answer: Pick<Answer<unknown>, "failed" | "refresh">;
  error: string;
}) {
  const t = useTranslations("States");
  const colors = useColors();
  if (!failed) {
    return (
      <ActivityIndicator
        accessibilityLabel={t("loading")}
        className="py-4"
        color={colors.primary}
      />
    );
  }
  return (
    <View className="gap-3">
      <FieldError>{error}</FieldError>
      <View className="flex-row">
        <Button variant="outline" label={t("retry")} onPress={() => void refresh()} />
      </View>
    </View>
  );
}
