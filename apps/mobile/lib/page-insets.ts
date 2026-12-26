import { createContext, use } from "react";
import { type EdgeInsets, useSafeAreaInsets } from "react-native-safe-area-context";

/** What the frame around a page leaves of the safe area: its bars cover the other edges. */
export const PageInsets = createContext<EdgeInsets | null>(null);

/** The safe area inside a page. A sheet covers the whole window, so it uses the phone's own. */
export function usePageInsets(): EdgeInsets {
  const phone = useSafeAreaInsets();
  return use(PageInsets) ?? phone;
}
