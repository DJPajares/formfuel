import { avatarColorOf, initialsOf } from "@formfuel/shared";
import UserRound from "lucide-react-native/icons/user-round";
import { View } from "react-native";
import { Text } from "../text";
import { useColors } from "../colors";

const TONES = {
  primary: { box: "bg-primary/15", text: "text-primary" },
  success: { box: "bg-success/15", text: "text-success" },
  danger: { box: "bg-danger/15", text: "text-danger" },
} as const;

/** A client's own color, in the web's order (apps/web/components/plans/plan-avatar.tsx). */
const OWN = [
  { box: "bg-set-working/20", text: "text-set-working" },
  { box: "bg-success/20", text: "text-success" },
  { box: "bg-warning/20", text: "text-warning" },
  { box: "bg-pr/20", text: "text-pr" },
  { box: "bg-primary/15", text: "text-primary" },
] as const;

/** A person's initials. A coach's have a ring in the coach color. */
export function Avatar({
  name,
  id,
  self = false,
  large = false,
  small = false,
  coach = false,
  tone = "primary",
}: {
  name: string;
  /** Gives them a color of their own. */
  id?: string;
  /** The coach, among their own clients. */
  self?: boolean;
  large?: boolean;
  small?: boolean;
  coach?: boolean;
  /** How their week goes. */
  tone?: keyof typeof TONES;
}) {
  const colors = useColors();
  const initials = initialsOf(name);
  const { box, text } = self
    ? { box: "bg-primary", text: "text-primary-foreground" }
    : (id !== undefined && OWN[avatarColorOf(id, OWN.length)]) || TONES[tone];
  return (
    <View
      accessible={false}
      aria-hidden
      className={`items-center justify-center rounded-full ${large ? "size-14" : small ? "size-8" : "size-11"} ${
        coach ? "border-2 border-coach bg-surface-raised" : box
      }`}
    >
      {initials ? (
        <Text
          className={`font-bold ${coach ? "text-coach" : text} ${large ? "text-lg" : "text-sm"}`}
        >
          {initials}
        </Text>
      ) : (
        <UserRound size={small ? 16 : 22} color={colors[coach ? "coach" : tone]} />
      )}
    </View>
  );
}
