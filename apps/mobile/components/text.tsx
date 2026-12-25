import { type ComponentProps, createContext, use } from "react";
import { Text as NativeText, TextInput as NativeTextInput, type TextProps } from "react-native";

/** The weights global.css gives a font file to. */
const WEIGHT = /(?:^|\s)font-(?:medium|semibold|bold|extrabold)\b/;

/** A phone has no font for a whole screen: text without a weight gets the regular one here. */
function withFont(className = "") {
  return WEIGHT.test(className) ? className : `font-normal ${className}`;
}

/** Inside other text, where the weight comes from. */
const Inside = createContext(false);

/** React Native's text in the brand's typeface. Use it instead of React Native's own. */
export function Text({ className, ...props }: TextProps) {
  const inside = use(Inside);
  return (
    <Inside value>
      <NativeText className={inside ? className : withFont(className)} {...props} />
    </Inside>
  );
}

/** React Native's text input in the brand's typeface, its placeholder quieter than what is typed. */
export function TextInput({ className, ...props }: ComponentProps<typeof NativeTextInput>) {
  return (
    <NativeTextInput
      className={withFont(className)}
      placeholderTextColorClassName="accent-muted-foreground"
      {...props}
    />
  );
}
