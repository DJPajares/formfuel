import X from "lucide-react-native/icons/x";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconButton } from "./button";

/** A sheet from the bottom on phones, in the middle on tablets. */
export function Sheet({
  title,
  description,
  closeLabel,
  tall = false,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  closeLabel: string;
  /** Always as high as it can be, for a list that changes length as it is searched. */
  tall?: boolean;
  onClose: () => void;
  /** A `SheetBody`, then its actions, which stay in thumb reach. */
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      {/* Edge to edge, Android doesn't make room for the keyboard by itself. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View className="flex-1 items-center justify-end bg-black/60 md:justify-center">
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            onPress={onClose}
            className="absolute inset-0"
          />
          <View
            className={`${tall ? "h-[92%]" : "max-h-[92%]"} w-full max-w-xl gap-3 rounded-t-3xl bg-surface p-4 md:rounded-3xl`}
            style={{ paddingBottom: insets.bottom + 16 }}
          >
            <View className="flex-row items-start gap-2">
              <View className="flex-1 gap-1">
                <Text accessibilityRole="header" className="text-xl font-bold text-foreground">
                  {title}
                </Text>
                {description && (
                  <Text className="text-sm text-muted-foreground">{description}</Text>
                )}
              </View>
              <IconButton icon={X} label={closeLabel} onPress={onClose} />
            </View>
            {children}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** The part of a sheet that scrolls when it is too tall. */
export function SheetBody({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      className="shrink grow-0"
      contentContainerClassName="gap-3"
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}
