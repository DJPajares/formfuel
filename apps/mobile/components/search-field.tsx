import Search from "lucide-react-native/icons/search";
import { View } from "react-native";
import { TextInput } from "./text";
import { useColors } from "./colors";
import { INPUT } from "./field";

/** A search box. */
export function SearchField({
  label,
  placeholder,
  value,
  round = false,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  round?: boolean;
  onChange: (value: string) => void;
}) {
  const colors = useColors();
  return (
    <View className="flex-1 justify-center">
      <TextInput
        accessibilityLabel={label}
        placeholder={placeholder}
        value={value}
        autoCorrect={false}
        returnKeyType="search"
        onChangeText={onChange}
        className={`${INPUT} grow bg-surface pl-11 ${round ? "rounded-full" : ""}`}
      />
      <View pointerEvents="none" className="absolute left-4">
        <Search size={18} color={colors["muted-foreground"]} />
      </View>
    </View>
  );
}
