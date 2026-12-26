import { type Href, router } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { AccountMenu } from "./account-menu";
import { useBeside } from "./breakpoints";
import { IconButton } from "./button";
import { useColors } from "./colors";
import { Press } from "./press";
import { SpokenText } from "./spoken-text";

/** The way back to the page above this one, for a page that no tab opens. */
export function BackLink({
  label,
  to,
  look = "chevron",
}: {
  label: string;
  to: Href;
  /** A button above the calendar. */
  look?: "chevron" | "button";
}) {
  const colors = useColors();
  const Icon = look === "chevron" ? ChevronLeft : ArrowLeft;
  const button = look === "button";
  return (
    <Press
      accessibilityRole="link"
      onPress={() => (router.canGoBack() ? router.back() : router.replace(to))}
      className={`h-11 flex-row items-center gap-1.5 self-start active:opacity-80 ${
        button ? "rounded-full bg-surface-raised px-3.5" : "-mt-1 -mb-3 pr-3"
      }`}
    >
      <Icon size={16} color={colors[button ? "foreground" : "muted-foreground"]} />
      <Text
        className={`text-sm ${button ? "font-semibold text-foreground" : "font-medium text-muted-foreground"}`}
      >
        {label}
      </Text>
    </Press>
  );
}

/** Back from a page inside another one, such as an exercise in a list of them. */
export function BackRow({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-1 self-start active:opacity-80"
    >
      <ChevronLeft size={20} color={colors.foreground} style={{ flexShrink: 0 }} />
      <Text numberOfLines={1} className="shrink text-base font-medium text-foreground">
        {label}
      </Text>
    </Press>
  );
}

/**
 * The top of a page: its title, with an optional line under it and actions beside it. On a phone a
 * page without a way back (`main`) also has the account button here; from a tablet up it is at the side.
 */
export function PageTitle({
  title,
  description,
  main = false,
  icon: Icon,
  children,
}: {
  title: string;
  description?: string;
  main?: boolean;
  icon?: LucideIcon;
  /** Beside the title. */
  children?: ReactNode;
}) {
  const colors = useColors();
  const beside = useBeside();
  return (
    <View className={`gap-1 ${main ? "px-1 md:px-0" : ""}`}>
      <View className="min-h-11 flex-row items-center justify-between gap-3">
        <View className="shrink flex-row items-center gap-2">
          {Icon && <Icon size={24} color={colors.primary} style={{ flexShrink: 0 }} />}
          <Text
            accessibilityRole="header"
            numberOfLines={main ? 1 : undefined}
            className={`shrink font-bold tracking-tight text-foreground ${
              main ? "text-3xl md:text-4xl" : "text-2xl md:text-3xl"
            }`}
          >
            {title}
          </Text>
        </View>
        {(children || (main && !beside)) && (
          <View className="flex-row items-center gap-2">
            {children}
            {main && !beside && (
              <View className="-mr-1.5">
                <AccountMenu place="header" />
              </View>
            )}
          </View>
        )}
      </View>
      {description && <Text className="text-base text-muted-foreground">{description}</Text>}
    </View>
  );
}

/** The top of a page you step into: a round way back, the title, and its few actions. */
export function SubPageTitle({
  title,
  description,
  backLabel,
  to,
  back = true,
  children,
}: {
  title: string;
  description?: string;
  /** Where back goes, for screen readers. */
  backLabel: string;
  to: Href;
  /** False where the page above is beside this one. */
  back?: boolean;
  /** At the end. */
  children?: ReactNode;
}) {
  return (
    <View className="min-h-11 flex-row items-center gap-3">
      {back && (
        <IconButton
          icon={ChevronLeft}
          variant="secondary"
          label={backLabel}
          onPress={() => (router.canGoBack() ? router.back() : router.replace(to))}
        />
      )}
      <View className="flex-1">
        {title !== "" && (
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            className="text-2xl leading-8 font-bold tracking-tight text-foreground md:text-3xl md:leading-9"
          >
            {title}
          </Text>
        )}
        {description && (
          <SpokenText numberOfLines={1} className="text-base text-muted-foreground">
            {description}
          </SpokenText>
        )}
      </View>
      {children && <View className="flex-row items-center gap-2">{children}</View>}
    </View>
  );
}

/** The title of a group of cards. */
export function GroupLabel({ children }: { children: string }) {
  return (
    <Text
      accessibilityRole="header"
      className="mx-1 shrink text-lg font-semibold tracking-tight text-foreground"
    >
      {children}
    </Text>
  );
}

/** A small action beside a label, such as to the page with all of it. */
export function TextLink({
  icon: Icon,
  label,
  accessibilityLabel = label,
  onPress,
}: {
  icon?: LucideIcon;
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      className="-my-2 h-11 flex-row items-center gap-1.5 px-3 active:opacity-80"
    >
      {Icon && <Icon size={16} color={colors.primary} />}
      <Text className="text-sm font-semibold text-primary">{label}</Text>
    </Press>
  );
}
