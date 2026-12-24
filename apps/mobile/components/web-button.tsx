import ExternalLink from "lucide-react-native/icons/external-link";
import { Alert, Pressable, Text } from "react-native";
import { useTranslations } from "use-intl";
import { openWeb, WEB_HOST } from "../lib/web";
import { useColors } from "./colors";

/** A link to a web app page, for what this app can't do yet. */
export function WebButton({
  path,
  label,
  accessibilityLabel,
  variant = "secondary",
  compact = false,
}: {
  path: string;
  label: string;
  accessibilityLabel?: string;
  variant?: "primary" | "secondary";
  compact?: boolean;
}) {
  const t = useTranslations("Web");
  const colors = useColors();
  const primary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() =>
        void openWeb(path).then((opened) => {
          if (!opened) Alert.alert(t("failed", { url: WEB_HOST }));
        })
      }
      className={`min-h-12 flex-row items-center justify-center gap-2 rounded-full active:opacity-80 ${
        compact ? "px-4" : "px-6 py-3"
      } ${primary ? "bg-primary" : "bg-secondary"}`}
    >
      <Text
        className={`font-semibold ${compact ? "text-sm" : "text-base"} ${
          primary ? "text-primary-foreground" : "text-secondary-foreground"
        }`}
      >
        {label}
      </Text>
      <ExternalLink
        size={compact ? 14 : 18}
        color={primary ? colors["primary-foreground"] : colors["secondary-foreground"]}
      />
    </Pressable>
  );
}
