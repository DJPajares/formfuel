import MapPin from "lucide-react-native/icons/map-pin";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "../button";
import { useColors } from "../colors";
import { Popover } from "../popover";
import { Press } from "../press";
import { Text } from "../text";

/**
 * A quiet question under an exercise: is it at the gym the client trains at? Only offered while
 * the app doesn't know (`asksGym`), and never in the way of a set.
 */
export function GymQuestion({
  name,
  gym,
  onAnswer,
}: {
  /** The exercise's. */
  name: string;
  /** The gym's name. */
  gym: string;
  onAnswer: (here: boolean) => void;
}) {
  const t = useTranslations("AvailableAt");
  const colors = useColors();
  return (
    <View className="flex-row">
      <Popover
        width={320}
        renderButton={(show, open) => (
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("isItHereLabel", { name, gym })}
            accessibilityState={{ expanded: open }}
            onPress={show}
            className="min-h-12 flex-row items-center gap-1.5 active:opacity-80"
          >
            <MapPin size={16} color={colors.primary} style={{ flexShrink: 0 }} />
            <Text className="shrink text-sm text-muted-foreground underline decoration-dashed">
              {t("isItHere", { gym })}
            </Text>
          </Press>
        )}
      >
        {(close) => {
          const answer = (here: boolean) => {
            close();
            onAnswer(here);
          };
          return (
            <View className="gap-3 p-3.5">
              <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
                {t("isItHereTitle", { name, gym })}
              </Text>
              <View className="flex-row gap-2">
                <Button variant="secondary" label={t("itsHere")} onPress={() => answer(true)} />
                <Button variant="secondary" label={t("itsNotHere")} onPress={() => answer(false)} />
              </View>
            </View>
          );
        }}
      </Popover>
    </View>
  );
}
