import { initialsOf } from "@formfuel/shared";
import { usePathname } from "expo-router";
import Check from "lucide-react-native/icons/check";
import ChevronsUpDown from "lucide-react-native/icons/chevrons-up-down";
import ClipboardList from "lucide-react-native/icons/clipboard-list";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import UserRound from "lucide-react-native/icons/user-round";
import { type ComponentRef, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Modal,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount, type View as AccountView } from "../lib/account";
import { useColors } from "./colors";
import { Enter } from "./motion";
import { Press } from "./press";

const VIEWS: AccountView[] = ["client", "coach"];

/** The person's initials, in the shape and color of the view they are in: round, or a coach's. */
function ViewAvatar({ name, view }: { name: string; view: AccountView }) {
  const colors = useColors();
  const initials = initialsOf(name);
  const coach = view === "coach";
  const color = coach ? "text-coach" : "text-primary";
  return (
    <View
      className={`size-10 items-center justify-center border ${
        coach
          ? "rounded-xl border-coach/40 bg-coach/15"
          : "rounded-full border-primary/30 bg-primary/15"
      }`}
    >
      {initials ? (
        <Text className={`text-base font-bold ${color}`}>{initials}</Text>
      ) : (
        <UserRound size={20} color={colors[coach ? "coach" : "primary"]} />
      )}
      {coach && (
        <View className="absolute -right-1 -bottom-1 size-5 items-center justify-center rounded-md border-2 border-background bg-coach">
          <ClipboardList size={10} strokeWidth={2.75} color={colors["coach-foreground"]} />
        </View>
      )}
    </View>
  );
}

/** Both views as rows: what each is for, what is new there, and which one is open. */
function ViewRows({ onPicked }: { onPicked: () => void }) {
  const t = useTranslations("ViewSwitch");
  const format = useFormatter();
  const colors = useColors();
  const { view, switchView, inbox } = useAccount();
  const path = usePathname();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("title")}
      className="gap-1 rounded-2xl bg-surface-raised p-1"
    >
      {VIEWS.map((option) => {
        const on = option === view;
        const coach = option === "coach";
        const unread = inbox.unreadIn(option);
        const Icon = coach ? ClipboardList : Dumbbell;
        const tone = coach ? "coach" : "primary";
        return (
          <Press
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={[t(option), t(`${option}Hint`), unread > 0 && t("new", { unread })]
              .filter(Boolean)
              .join(", ")}
            onPress={() => {
              onPicked();
              if (on) return;
              switchView(option, path);
              AccessibilityInfo.announceForAccessibility(t("now", { view: t(option) }));
            }}
            className={`min-h-16 flex-row items-center gap-3 rounded-xl border p-2.5 active:opacity-80 ${
              !on
                ? "border-transparent"
                : coach
                  ? "border-coach/40 bg-card"
                  : "border-primary/40 bg-card"
            }`}
          >
            <View
              className={`size-10 items-center justify-center ${
                coach ? "rounded-xl bg-coach/15" : "rounded-full bg-primary/15"
              }`}
            >
              <Icon size={20} color={colors[tone]} />
            </View>
            <View className="flex-1">
              <Text className="text-base font-semibold text-foreground">{t(option)}</Text>
              <Text className="text-sm text-muted-foreground">{t(`${option}Hint`)}</Text>
            </View>
            {on ? (
              <Check size={20} color={colors[tone]} style={{ flexShrink: 0 }} />
            ) : (
              unread > 0 && (
                <View className="min-h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5">
                  <Text className="text-sm font-bold text-primary-foreground">
                    {format.number(unread)}
                  </Text>
                </View>
              )
            )}
          </Press>
        );
      })}
    </View>
  );
}

/** At the top of each tab, for someone who both trains and coaches: which view is open, and the other. */
export function ViewSwitch() {
  const t = useTranslations("ViewSwitch");
  const colors = useColors();
  const { me, view, inbox } = useAccount();
  const { width, height } = useWindowDimensions();
  const button = useRef<ComponentRef<typeof View>>(null);
  /** Where the menu hangs from, while it is open. */
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const close = () => setAt(null);
  const other = inbox.unreadIn(view === "coach" ? "client" : "coach");
  return (
    <>
      <View ref={button} collapsable={false}>
        <Press
          accessibilityRole="button"
          accessibilityLabel={t("open", { view: t(view), unread: other })}
          accessibilityState={{ expanded: at !== null }}
          onPress={() =>
            button.current?.measureInWindow((x, y, wide, tall) =>
              setAt({ top: y + tall + 4, right: width - x - wide }),
            )
          }
          className="h-12 flex-row items-center gap-0.5 active:opacity-80"
        >
          <ChevronsUpDown size={16} color={colors["muted-foreground"]} />
          <ViewAvatar name={me.data?.displayName ?? ""} view={view} />
          {other > 0 && (
            <View className="absolute top-0 -right-0.5 size-3.5 rounded-full border-2 border-background bg-primary" />
          )}
        </Press>
      </View>
      {at && (
        <Modal
          transparent
          statusBarTranslucent
          navigationBarTranslucent
          animationType="none"
          onRequestClose={close}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("close")}
            onPress={close}
            className="absolute inset-0 bg-black/40"
          />
          <View style={{ position: "absolute", ...at, width: Math.min(300, width - 32) }}>
            <Enter y={-6} className="rounded-3xl border border-border bg-card p-2">
              <ScrollView style={{ maxHeight: height - at.top - 48 }}>
                <ViewRows onPicked={close} />
              </ScrollView>
            </Enter>
          </View>
        </Modal>
      )}
    </>
  );
}
