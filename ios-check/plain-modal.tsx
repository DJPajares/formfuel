// PLAIN
import type { ComponentProps } from "react";
import { Modal } from "react-native";

export function FullModal(props: ComponentProps<typeof Modal>) {
  return <Modal {...props} statusBarTranslucent navigationBarTranslucent />;
}
