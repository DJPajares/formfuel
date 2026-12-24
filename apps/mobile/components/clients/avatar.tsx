import { initialsOf } from "@formfuel/shared";
import UserRound from "lucide-react-native/icons/user-round";
import { Text, View } from "react-native";
import { useColors } from "../colors";

/** A person's initials. */
export function Avatar({ name, large = false }: { name: string; large?: boolean }) {
  const colors = useColors();
  const initials = initialsOf(name);
  return (
    <View
      accessible={false}
      aria-hidden
      className={`items-center justify-center rounded-full bg-primary/15 ${
        large ? "size-14" : "size-12"
      }`}
    >
      {initials ? (
        <Text className={`font-bold text-primary ${large ? "text-lg" : "text-base"}`}>
          {initials}
        </Text>
      ) : (
        <UserRound size={22} color={colors.primary} />
      )}
    </View>
  );
}
