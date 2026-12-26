import { router, usePathname } from "expo-router";
import { useNetworkState } from "expo-network";
import type { LucideIcon } from "lucide-react-native";
import Apple from "lucide-react-native/icons/apple";
import CircleUser from "lucide-react-native/icons/circle-user";
import ClipboardList from "lucide-react-native/icons/clipboard-list";
import CloudOff from "lucide-react-native/icons/cloud-off";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import Library from "lucide-react-native/icons/library";
import ListChecks from "lucide-react-native/icons/list-checks";
import Users from "lucide-react-native/icons/users";
import { type ReactNode, useEffect, useState } from "react";
import { Keyboard, ScrollView, useWindowDimensions, View } from "react-native";
import { Text } from "./text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { NAV_BAR } from "@formfuel/shared";
import { type View as AccountView, useAccount } from "../lib/account";
import { PageInsets } from "../lib/page-insets";
import { AccountMenu } from "./account-menu";
import { BrandMark } from "./brand-mark";
import { RAIL_WIDTH, SIDEBAR_WIDTH } from "./breakpoints";
import { useColors } from "./colors";
import { NavBar } from "./nav-bar";
import { Press } from "./press";

type Tab = {
  key: "today" | "plan" | "nutrition" | "profile" | "clients" | "plans" | "exercises";
  href: "/" | "/plan" | "/nutrition" | "/profile" | "/clients" | "/plans" | "/exercises";
  icon: LucideIcon;
  /** The pages that belong to it, besides its own. */
  pages?: string[];
};

const NAV: Record<AccountView, Tab[]> = {
  client: [
    { key: "today", href: "/", icon: Dumbbell },
    { key: "plan", href: "/plan", icon: ListChecks, pages: ["/calendar"] },
    { key: "nutrition", href: "/nutrition", icon: Apple },
    { key: "profile", href: "/profile", icon: CircleUser, pages: ["/progress", "/invite"] },
  ],
  coach: [
    { key: "clients", href: "/clients", icon: Users },
    { key: "plans", href: "/plans", icon: ClipboardList },
    { key: "exercises", href: "/exercises", icon: Library },
    { key: "profile", href: "/profile", icon: CircleUser },
  ],
};

const isIn = ({ href, pages = [] }: Tab, path: string) =>
  [href, ...pages].some((page) => path === page || (page !== "/" && path.startsWith(`${page}/`)));

/**
 * The signed-in frame, the same as on the web (PRD §4.3): a header and a bottom bar on phones, a
 * rail on tablets and a sidebar on wider screens. It stays in place while pages change.
 */
export function Shell({ children }: { children: ReactNode }) {
  const phone = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { newHere } = useAccount();
  const typing = useKeyboardOpen();
  // Live workout mode takes the whole screen (PRD §9.1).
  const bare = usePathname().startsWith("/workout/") || newHere;
  const beside = width >= RAIL_WIDTH;
  return (
    <View className="flex-1 bg-background md:flex-row">
      {!bare && (beside ? <SideBar wide={width >= SIDEBAR_WIDTH} /> : <Header />)}
      <View className="flex-1">
        <PageInsets
          value={
            bare
              ? phone
              : beside
                ? { ...phone, left: 0 }
                : { ...phone, top: 0, ...(!typing && { bottom: NAV_BAR.gap }) }
          }
        >
          {children}
        </PageInsets>
      </View>
      {!bare && !beside && !typing && <BottomBar />}
    </View>
  );
}

/** The keyboard needs the room of the bottom bar. */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => setOpen(true));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setOpen(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return open;
}

function Header() {
  const t = useTranslations("Nav");
  const insets = useSafeAreaInsets();
  const coach = useAccount().view === "coach";
  return (
    <View
      className={`border-b bg-background ${coach ? "border-coach/35" : "border-border"}`}
      style={{ paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}
    >
      <View className="h-14 flex-row items-center justify-between gap-3 pr-2 pl-4">
        <View className="flex-row items-center gap-2">
          <BrandMark height={20} />
          <Text className="text-base font-semibold text-foreground">{t("appName")}</Text>
          {coach && <CoachBadge />}
        </View>
        <View className="flex-row items-center gap-3">
          <OfflineStatus short />
          <AccountMenu place="header" />
        </View>
      </View>
    </View>
  );
}

function CoachBadge() {
  const t = useTranslations("Nav");
  return (
    <View className="rounded-md border border-coach/35 bg-coach/15 px-1.5 py-0.5">
      <Text className="text-xs font-bold tracking-wider text-coach uppercase">
        {t("coachLabel")}
      </Text>
    </View>
  );
}

function BottomBar() {
  const t = useTranslations("Nav");
  const path = usePathname();
  const { view } = useAccount();
  return (
    <NavBar
      coach={view === "coach"}
      current={NAV[view].findIndex((tab) => isIn(tab, path))}
      tabs={NAV[view].map(({ key, icon, href }) => ({
        key,
        icon,
        label: t(key),
        onPress: () => open(href, path),
      }))}
    />
  );
}

/** Also from a page on top of the tabs, which this closes. */
const open = (href: Tab["href"], path: string) => path !== href && router.dismissTo(href);

function SideBar({ wide }: { wide: boolean }) {
  const t = useTranslations("Nav");
  const insets = useSafeAreaInsets();
  const coach = useAccount().view === "coach";
  return (
    <View
      className={`border-r bg-surface ${coach ? "border-coach/35" : "border-border"}`}
      style={{ width: (wide ? 256 : 96) + insets.left, paddingLeft: insets.left }}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 16,
        }}
        contentContainerClassName={`gap-4 ${wide ? "px-3" : "px-2"}`}
      >
        <View
          className={
            wide ? "flex-row flex-wrap items-center gap-2 px-3 py-1" : "items-center gap-1.5"
          }
        >
          <BrandMark height={wide ? 24 : 28} />
          {wide && <Text className="text-lg font-semibold text-foreground">{t("appName")}</Text>}
          {coach && <CoachBadge />}
          <OfflineStatus short={!wide} />
        </View>
        <View className="gap-1">
          <NavItems beside={wide} />
        </View>
        <View className="mt-auto">
          <AccountMenu place={wide ? "sidebar" : "rail"} />
        </View>
      </ScrollView>
    </View>
  );
}

function NavItems({ beside }: { beside: boolean }) {
  const t = useTranslations("Nav");
  const colors = useColors();
  const path = usePathname();
  const { view } = useAccount();
  return NAV[view].map((tab) => {
    const on = isIn(tab, path);
    const { key, href, icon: Icon } = tab;
    return (
      <View key={key}>
        <Press
          accessibilityRole="tab"
          accessibilityLabel={t(key)}
          accessibilityState={{ selected: on }}
          onPress={() => open(href, path)}
          className={`items-center rounded-lg active:opacity-80 ${
            beside ? "h-11 flex-row gap-3 px-3" : "h-16 justify-center gap-1"
          } ${on ? "bg-surface-raised" : ""}`}
        >
          <Icon
            size={beside ? 20 : 24}
            color={colors[!on ? "muted-foreground" : view === "coach" ? "coach" : "primary"]}
          />
          <Text
            numberOfLines={1}
            className={`text-sm ${on ? "font-semibold text-foreground" : "font-medium text-muted-foreground"}`}
          >
            {t(key)}
          </Text>
        </Press>
      </View>
    );
  });
}

/** Offline is not an error: what is logged is saved on the phone and syncs later (PRD §20.1). */
function OfflineStatus({ short }: { short: boolean }) {
  const t = useTranslations("Nav");
  const colors = useColors();
  const { isInternetReachable } = useNetworkState();
  if (isInternetReachable !== false) return null;
  return (
    <View accessible accessibilityLabel={t("offline")} className="flex-row items-center gap-1.5">
      <CloudOff size={14} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
      <Text className="shrink text-sm text-muted-foreground">
        {t(short ? "offlineShort" : "offline")}
      </Text>
    </View>
  );
}
