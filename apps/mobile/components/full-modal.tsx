import { type ComponentProps, useLayoutEffect, useState } from "react";
import { Modal, Platform } from "react-native";

// iOS doesn't open a modal while another one is still fading out: the new one never shows. So a
// sheet that takes the place of another waits until that one is gone.
const FADE_MS = 500;
let closedAt = 0;

/** A modal over the whole screen, also under the system bars. */
export function FullModal(props: Omit<ComponentProps<typeof Modal>, "visible">) {
  const [visible, setVisible] = useState(Platform.OS !== "ios");
  useLayoutEffect(() => {
    if (Platform.OS !== "ios") return;
    const wait = Math.max(0, closedAt + FADE_MS - Date.now());
    const timer = setTimeout(() => setVisible(true), wait);
    return () => clearTimeout(timer);
  }, []);
  // The modal it replaces runs this before the new one's effect above.
  useLayoutEffect(
    () => () => {
      closedAt = Date.now();
    },
    [],
  );
  return <Modal {...props} statusBarTranslucent navigationBarTranslucent visible={visible} />;
}
