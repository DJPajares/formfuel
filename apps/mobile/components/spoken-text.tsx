import { useEffect, useRef } from "react";
import { AccessibilityInfo, Platform, type TextProps } from "react-native";
import { Text } from "./text";

/**
 * Text that a screen reader says when it changes, and with `urgent` also when it appears. Android
 * does this by itself (a live region); iOS has to be told.
 */
export function SpokenText({
  urgent = false,
  children,
  ...text
}: { urgent?: boolean; children: string } & Omit<TextProps, "children">) {
  const said = text.accessibilityLabel ?? children;
  const last = useRef(urgent ? null : said);
  useEffect(() => {
    if (Platform.OS !== "ios" || last.current === said) return;
    last.current = said;
    AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  return (
    <Text
      accessibilityRole={urgent ? "alert" : undefined}
      accessibilityLiveRegion={urgent ? "assertive" : "polite"}
      {...text}
    >
      {children}
    </Text>
  );
}
