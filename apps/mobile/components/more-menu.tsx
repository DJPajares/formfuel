import type { LucideIcon } from "lucide-react-native";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import { View } from "react-native";
import { Text } from "./text";
import { IconButton } from "./button";
import { useColors } from "./colors";
import { Popover } from "./popover";
import { Press } from "./press";

export type MenuItem = {
  icon: LucideIcon;
  label: string;
  /** Can't be undone: in red, under a line. */
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

/** Three dots that open the less common actions of what they are on. */
export function MoreMenu({
  label,
  outlined = false,
  items,
}: {
  label: string;
  outlined?: boolean;
  items: readonly MenuItem[];
}) {
  return (
    <Popover
      width={224}
      align="end"
      renderButton={(show) => (
        <IconButton
          icon={Ellipsis}
          variant={outlined ? "outline" : "ghost"}
          label={label}
          onPress={show}
        />
      )}
    >
      {(close) => (
        <View className="p-1.5">
          {items.map((item) => (
            <MenuRow key={item.label} item={item} onClose={close} />
          ))}
        </View>
      )}
    </Popover>
  );
}

function MenuRow({
  item: { icon: Icon, label, danger = false, disabled = false, onPress },
  onClose,
}: {
  item: MenuItem;
  onClose: () => void;
}) {
  const colors = useColors();
  return (
    <>
      {danger && <View className="mx-1 my-1 h-px bg-border" />}
      <Press
        accessibilityRole="menuitem"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => {
          onClose();
          onPress();
        }}
        className={`min-h-12 flex-row items-center gap-3 rounded-xl px-3 active:bg-surface-raised ${
          disabled ? "opacity-50" : ""
        }`}
      >
        <Icon size={18} color={colors[danger ? "danger" : "muted-foreground"]} />
        <Text className={`flex-1 text-base ${danger ? "text-danger" : "text-foreground"}`}>
          {label}
        </Text>
      </Press>
    </>
  );
}
