import { initialsOf } from "@formfuel/shared";
import Pencil from "lucide-react-native/icons/pencil";
import UserRound from "lucide-react-native/icons/user-round";
import { type ReactNode, useId, useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import { useFormatter, useTranslations } from "use-intl";
import { isSolo, type Me, useAccount, type View as AccountView } from "../lib/account";
import { useMyStats } from "../lib/me";
import { IconButton } from "./button";
import { useColors } from "./colors";
import { DisplayNameSheet } from "./display-name";
import { ProfileGlow } from "./glow";
import { useCount } from "./motion";

/** The profile card, then the rest: under each other on a phone, side by side from tablets up. */
export function ProfileColumns({ card, children }: { card: ReactNode; children: ReactNode }) {
  return (
    <View className="gap-5 md:flex-row md:items-start lg:gap-6">
      <View className="md:w-1/2 md:shrink lg:w-5/12">{card}</View>
      <View className="gap-6 md:w-1/2 md:shrink lg:w-7/12">{children}</View>
    </View>
  );
}

/** Who the client is, with this week as the ring around their initials. */
export function ProfileCard() {
  const t = useTranslations("ProfileCard");
  const tName = useTranslations("DisplayName");
  const { me } = useAccount();
  const stats = useMyStats();
  const [naming, setNaming] = useState(false);
  const name = me.data?.displayName.trim() ?? "";
  const week = stats?.client?.week;
  return (
    <View className="overflow-hidden rounded-2xl border border-border bg-card">
      <ProfileGlow />
      <View className="items-center gap-4 px-5 pt-6">
        <BigAvatar
          name={name}
          share={week?.target ? Math.min(1, week.completed / week.target) : 0}
        />
        {me.data && (
          <View className="items-center gap-1">
            <View className="max-w-full flex-row items-center gap-1 pl-12">
              <Text
                accessibilityRole="header"
                className="shrink text-center text-3xl font-bold tracking-tight text-card-foreground"
              >
                {name || t("noNameTitle")}
              </Text>
              <IconButton
                quiet
                icon={Pencil}
                label={t("editName")}
                onPress={() => setNaming(true)}
              />
            </View>
            <Text className="text-center text-base text-muted-foreground md:text-sm">
              {tName("hint")}
            </Text>
          </View>
        )}
        {me.data && <Roles me={me.data} />}
      </View>
      <ProfileNumbers view="client" stats={stats} />
      {naming && <DisplayNameSheet onClose={() => setNaming(false)} />}
    </View>
  );
}

const SIZE = 120;
const RADIUS = 55;
const LENGTH = 2 * Math.PI * RADIUS;

function BigAvatar({ name, share }: { name: string; share: number }) {
  const colors = useColors();
  const id = useId();
  const shown = useCount(share, 0);
  const initials = initialsOf(name);
  const ring = { cx: 60, cy: 60, r: RADIUS, fill: "none", strokeWidth: 6 };
  return (
    <View
      accessible={false}
      aria-hidden
      className="items-center justify-center"
      style={{ width: SIZE, height: SIZE }}
    >
      <View className="absolute inset-0">
        <Svg width={SIZE} height={SIZE} viewBox="0 0 120 120">
          <Defs>
            <LinearGradient id={id} x1={0} y1={0} x2={1} y2={1}>
              <Stop offset={0} stopColor={colors["muscle-secondary"]} />
              <Stop offset={1} stopColor={colors.primary} />
            </LinearGradient>
          </Defs>
          <Circle {...ring} stroke={colors["surface-raised"]} />
          {share > 0 && (
            <Circle
              {...ring}
              stroke={colors.primary}
              strokeLinecap="round"
              strokeDasharray={LENGTH}
              strokeDashoffset={LENGTH * (1 - shown)}
              transform="rotate(-90 60 60)"
            />
          )}
          <Circle
            cx={60}
            cy={60}
            r={48}
            fill={initials ? `url(#${id})` : colors["surface-raised"]}
          />
        </Svg>
      </View>
      {initials ? (
        <Text className="text-4xl font-bold tracking-tight text-primary-foreground">
          {initials}
        </Text>
      ) : (
        <UserRound size={40} color={colors["muted-foreground"]} />
      )}
    </View>
  );
}

/** What the person is here: a coach, a client, their own coach, or several of these. */
function Roles({ me }: { me: Me }) {
  const t = useTranslations("Account");
  const roles = [
    me.isCoach && t("roleCoach"),
    me.hasActiveCoach && t("roleClient"),
    isSolo(me) && t("roleSolo"),
  ].filter((role) => role !== false);
  return (
    <View className="flex-row flex-wrap justify-center gap-2">
      {roles.map((role) => (
        <View key={role} className="h-8 justify-center rounded-full bg-surface-raised px-3">
          <Text className="text-sm font-medium text-foreground">{role}</Text>
        </View>
      ))}
    </View>
  );
}

/** Three of the person's own numbers, under a profile card. Not there while they can't be asked for. */
export function ProfileNumbers({
  view,
  stats,
}: {
  view: AccountView;
  stats: ReturnType<typeof useMyStats>;
}) {
  const t = useTranslations("ProfileCard");
  const format = useFormatter();
  const { client, coach } = stats ?? {};
  let numbers: { label: string; value: string; spoken?: string; tone?: string }[] = [];
  if (view === "client" && client) {
    const { workouts, thisMonth, streak } = client;
    const weeks = streak.current;
    numbers = [
      { label: t("workouts", { count: workouts }), value: format.number(workouts) },
      { label: t("thisMonth"), value: format.number(thisMonth) },
      {
        label: t("weekStreak"),
        value: weeks > 0 ? t("streakValue", { weeks }) : t("streakNone"),
        spoken: t("streakSr", { weeks }),
        ...(weeks > 0 && { tone: "text-primary" }),
      },
    ];
  } else if (view === "coach" && coach) {
    const { activeClients, plans, clientWorkoutsThisWeek } = coach;
    numbers = [
      { label: t("activeClients", { count: activeClients }), value: format.number(activeClients) },
      { label: t("plans", { count: plans }), value: format.number(plans) },
      {
        label: t("clientWorkouts"),
        value: format.number(clientWorkoutsThisWeek),
        ...(clientWorkoutsThisWeek > 0 && { tone: "text-success" }),
      },
    ];
  }
  if (numbers.length === 0) return <View className="h-6" />;
  return (
    <View className="mt-6 flex-row border-t border-border">
      {numbers.map(({ label, value, spoken, tone = "text-foreground" }, i) => (
        <View
          key={label}
          accessible
          accessibilityLabel={spoken ?? `${value} ${label}`}
          className={`flex-1 items-center gap-0.5 px-2 py-4 ${i > 0 ? "border-l border-border" : ""}`}
        >
          <Text style={{ fontVariant: ["tabular-nums"] }} className={`text-2xl font-bold ${tone}`}>
            {value}
          </Text>
          <Text className="text-center text-sm leading-tight text-muted-foreground">{label}</Text>
        </View>
      ))}
    </View>
  );
}
