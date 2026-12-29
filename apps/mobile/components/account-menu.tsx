import { initialsOf } from "@formfuel/shared";
import { router, usePathname } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import Bell from "lucide-react-native/icons/bell";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ChevronsUpDown from "lucide-react-native/icons/chevrons-up-down";
import ClipboardList from "lucide-react-native/icons/clipboard-list";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import LogOut from "lucide-react-native/icons/log-out";
import Moon from "lucide-react-native/icons/moon";
import Settings from "lucide-react-native/icons/settings";
import Sun from "lucide-react-native/icons/sun";
import UserRound from "lucide-react-native/icons/user-round";
import { type ComponentRef, type ReactNode, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { Text } from "./text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFormatter, useTranslations } from "use-intl";
import { useUniwind } from "uniwind";
import { useAccount, type View as AccountView } from "../lib/account";
import { signOut } from "../lib/supabase";
import { useTheme } from "../lib/theme";
import { useColors } from "./colors";
import { FieldError } from "./field";
import { InboxPanel } from "./inbox-panel";
import { Enter } from "./motion";
import { Press } from "./press";
import { ScrollShadow, useScrollShadow } from "./scroll-shadow";

const VIEWS: AccountView[] = ["coach", "client"];
const WIDTH = 288;
const GAP = 8;

/** Where its button is: beside the page's title on phones, or at the foot of the rail or the sidebar. */
type Place = "header" | "rail" | "sidebar";

/** The person's initials, in the shape and color of the view they are in: round, or a coach's. */
function Avatar() {
  const colors = useColors();
  const { me, view, inbox } = useAccount();
  const initials = initialsOf(me.data?.displayName ?? "");
  const coach = view === "coach";
  return (
    <View
      className={`size-9 items-center justify-center border ${
        coach
          ? "rounded-xl border-coach/40 bg-coach/10"
          : "rounded-full border-primary/30 bg-primary/15"
      }`}
    >
      {initials ? (
        <Text className={`text-sm font-semibold ${coach ? "text-coach" : "text-primary"}`}>
          {initials}
        </Text>
      ) : (
        <UserRound size={18} color={colors[coach ? "coach" : "primary"]} />
      )}
      {coach && (
        <View
          className={`absolute -right-1.5 -bottom-1.5 size-5 items-center justify-center rounded-lg border-2 bg-coach border-background`}
        >
          <ClipboardList size={10} strokeWidth={2.75} color={colors["coach-foreground"]} />
        </View>
      )}
      {inbox.unread > 0 && (
        <View
          className={`absolute -top-1 -right-1 size-4 rounded-full border-2 bg-primary border-background`}
        />
      )}
    </View>
  );
}

/** The person's account: the other view, notifications, theme, settings, sign out. */
export function AccountMenu({ place }: { place: Place }) {
  const t = useTranslations("AccountMenu");
  const tNav = useTranslations("Nav");
  const colors = useColors();
  const { me, view, canSwitch, inbox } = useAccount();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const button = useRef<ComponentRef<typeof View>>(null);
  /** Where the menu hangs from, while it is open, and how much room it has there. */
  const [open, setOpen] = useState<{ at: ViewStyle; room: number } | null>(null);
  const close = () => setOpen(null);
  const name = me.data?.displayName.trim() || t("you");
  const coach = view === "coach";
  const viewName = tNav(coach ? "coachLabel" : "clientLabel");

  function show() {
    void inbox.refresh();
    button.current?.measureInWindow((x, y, wide, tall) => {
      if (place === "header") {
        const top = y + tall + GAP;
        return setOpen({
          at: { top, right: width - x - wide },
          room: height - top - insets.bottom - GAP,
        });
      }
      const foot = y + tall;
      setOpen({
        at: { bottom: height - foot, left: x + wide + GAP },
        room: foot - insets.top - GAP,
      });
    });
  }

  const arrows = (
    <ChevronsUpDown size={14} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
  );
  return (
    <>
      <View ref={button} collapsable={false}>
        <Press
          accessibilityRole="button"
          accessibilityLabel={t("open", { name, view: viewName, count: inbox.unread })}
          accessibilityState={{ expanded: open !== null }}
          onPress={show}
          className={`items-center active:opacity-80 ${
            {
              header: "h-12 min-w-12 flex-row justify-center gap-1.5 px-1.5",
              rail: "min-h-12 justify-center gap-1.5 rounded-xl p-1.5",
              sidebar: "min-h-12 flex-row gap-3 rounded-xl px-2 py-1.5",
            }[place]
          } ${open && place !== "header" ? "bg-surface-raised" : ""}`}
        >
          {place === "header" && canSwitch && arrows}
          <Avatar />
          {place === "rail" && canSwitch && (
            <View className="flex-row items-center gap-0.5">
              <Text
                className={`text-xs font-medium ${coach ? "text-coach" : "text-muted-foreground"}`}
              >
                {viewName}
              </Text>
              {arrows}
            </View>
          )}
          {place === "sidebar" && (
            <>
              <View className="flex-1">
                <Text numberOfLines={1} className="text-sm font-semibold text-foreground">
                  {name}
                </Text>
                <View className="flex-row items-center gap-1.5">
                  <View className={`size-1.5 rounded-full ${coach ? "bg-coach" : "bg-primary"}`} />
                  <Text
                    className={`text-xs ${coach ? "font-medium text-coach" : "text-muted-foreground"}`}
                  >
                    {viewName}
                  </Text>
                </View>
              </View>
              {canSwitch && arrows}
            </>
          )}
        </Press>
      </View>
      {open && (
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
            className="absolute inset-0"
          />
          <View style={{ position: "absolute", width: WIDTH, ...open.at }}>
            <Enter
              y={place === "header" ? -6 : 6}
              className="rounded-3xl border border-border bg-card shadow-xl"
            >
              <MenuScroll maxHeight={open.room}>
                <Menu name={name} onClose={close} />
              </MenuScroll>
            </Enter>
          </View>
        </Modal>
      )}
    </>
  );
}

function MenuScroll({ maxHeight, children }: { maxHeight: number; children: ReactNode }) {
  const shadow = useScrollShadow();
  return (
    <ScrollShadow shadow={shadow} size={24} color="card" className="overflow-hidden rounded-3xl">
      <ScrollView
        {...shadow.scrollProps}
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        style={{ maxHeight }}
        contentContainerClassName="gap-2.5 p-2"
      >
        {children}
      </ScrollView>
    </ScrollShadow>
  );
}

function Menu({ name, onClose }: { name: string; onClose: () => void }) {
  const t = useTranslations("AccountMenu");
  const tAccount = useTranslations("Account");
  const tTheme = useTranslations("ThemeSection");
  const format = useFormatter();
  const colors = useColors();
  const { view, canSwitch, inbox } = useAccount();
  const theme = useUniwind().theme === "light" ? "light" : "dark";
  const [, setTheme] = useTheme();
  const path = usePathname();
  const [reading, setReading] = useState(false);
  const [leaving, setLeaving] = useState<"idle" | "signingOut" | "failed">("idle");
  const coach = view === "coach";
  const ThemeIcon = theme === "dark" ? Moon : Sun;

  async function leave() {
    setLeaving("signingOut");
    try {
      // Once signed out, the app leaves every page of the account.
      await signOut();
    } catch {
      setLeaving("failed");
    }
  }

  if (reading) return <InboxPanel onBack={() => setReading(false)} onOpen={onClose} />;
  return (
    <>
      <View className="flex-row items-center gap-2 pt-1.5 pr-1 pl-2">
        <View className="flex-1">
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            className="text-base font-semibold text-foreground"
          >
            {name}
          </Text>
          <Text className={`text-sm font-medium ${coach ? "text-coach" : "text-primary"}`}>
            {t(coach ? "coachWorkspace" : "clientWorkspace")}
          </Text>
        </View>
        <Press
          accessibilityRole="button"
          accessibilityLabel={t("themeTile", { current: theme })}
          onPress={() => {
            const next = theme === "dark" ? "light" : "dark";
            setTheme(next);
            onClose();
            AccessibilityInfo.announceForAccessibility(tTheme(next));
          }}
          className="size-11 items-center justify-center rounded-xl bg-surface-raised active:opacity-80"
        >
          <ThemeIcon size={16} color={colors.foreground} />
        </Press>
      </View>
      {canSwitch && <Views path={path} onPicked={onClose} />}
      <View className="gap-0.5">
        <Row
          icon={Bell}
          label={t("inbox")}
          spoken={t("inboxTile", { count: inbox.unread })}
          onPress={() => setReading(true)}
        >
          {inbox.unread > 0 && (
            <View className="min-w-5 items-center rounded-full bg-primary px-1.5">
              <Text className="text-xs leading-5 font-bold text-primary-foreground">
                {format.number(inbox.unread)}
              </Text>
            </View>
          )}
          <ChevronRight size={16} color={colors["muted-foreground"]} />
        </Row>
        <Row
          icon={Settings}
          label={t("settings")}
          onPress={() => {
            onClose();
            router.navigate("/settings");
          }}
        >
          <ChevronRight size={16} color={colors["muted-foreground"]} />
        </Row>
      </View>
      <View className="border-t border-border pt-1">
        <Row
          icon={LogOut}
          label={tAccount(leaving === "signingOut" ? "signingOut" : "signOut")}
          disabled={leaving === "signingOut"}
          onPress={() => void leave()}
        />
        {leaving === "failed" && (
          <View className="px-2.5 pb-1">
            <FieldError>{tAccount("signOutFailed")}</FieldError>
          </View>
        )}
      </View>
    </>
  );
}

/** Both views: what each is for, what is new in the other, and which one is open. */
function Views({ path, onPicked }: { path: string; onPicked: () => void }) {
  const t = useTranslations("AccountMenu");
  const tNav = useTranslations("Nav");
  const format = useFormatter();
  const colors = useColors();
  const { view, switchView, inbox } = useAccount();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("viewLabel")}
      className="gap-1 rounded-2xl bg-surface-raised p-1"
    >
      {VIEWS.map((option) => {
        const on = option === view;
        const coach = option === "coach";
        const unread = on ? 0 : inbox.unreadIn(option);
        const label = tNav(coach ? "coachLabel" : "clientLabel");
        const hint = t(coach ? "coachHint" : "clientHint");
        const tone = coach ? "coach" : "primary";
        const Icon = coach ? ClipboardList : Dumbbell;
        return (
          <Press
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={t("viewOption", { view: label, hint, unread })}
            onPress={() => {
              onPicked();
              if (on) return;
              switchView(option, path);
              AccessibilityInfo.announceForAccessibility(t("now", { view: label }));
            }}
            className={`min-h-14 flex-row items-center gap-2.5 rounded-xl border p-2 active:opacity-80 ${
              !on
                ? "border-transparent"
                : coach
                  ? "border-coach/40 bg-card"
                  : "border-primary/40 bg-card"
            }`}
          >
            <View
              className={`size-9 items-center justify-center ${
                coach ? "rounded-xl bg-coach/10" : "rounded-full bg-primary/15"
              }`}
            >
              <Icon size={16} color={colors[tone]} />
            </View>
            <View className="flex-1">
              <Text className="text-sm font-semibold text-foreground">{label}</Text>
              <Text className="text-xs text-muted-foreground">{hint}</Text>
            </View>
            {on && <Check size={16} color={colors[tone]} style={{ flexShrink: 0 }} />}
            {unread > 0 && (
              <View className="min-w-5 items-center rounded-full bg-primary px-1.5">
                <Text className="text-xs leading-5 font-bold text-primary-foreground">
                  {format.number(unread)}
                </Text>
              </View>
            )}
          </Press>
        );
      })}
    </View>
  );
}

function Row({
  icon: Icon,
  label,
  spoken = label,
  disabled = false,
  onPress,
  children,
}: {
  icon: LucideIcon;
  label: string;
  spoken?: string;
  disabled?: boolean;
  onPress: () => void;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-11 flex-row items-center gap-3 rounded-xl px-2.5 active:opacity-80 ${
        disabled ? "opacity-50" : ""
      }`}
    >
      <Icon size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
      <Text className="flex-1 text-sm font-medium text-foreground">{label}</Text>
      {children}
    </Press>
  );
}
