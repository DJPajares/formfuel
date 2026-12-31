import { HStack, Image, ProgressView, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import { font, foregroundStyle, padding, tint } from "@expo/ui/swift-ui/modifiers";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import type { WorkoutLiveProps } from "./types";

/**
 * iOS Lock Screen & Dynamic Island Live Activity for an active workout (PRD §9.1).
 *
 * Uses the `'widget'` directive so expo-widgets compiles this layout into the isolated SwiftUI
 * Widget Extension runtime. All strings and values arrive through `props`.
 */
const WorkoutLiveActivityComponent = (
  props: WorkoutLiveProps,
  environment: LiveActivityEnvironment,
) => {
  "widget";
  const lightBanner = environment.colorScheme === "light" && !environment.isLuminanceReduced;
  const islandAccent = environment.isLuminanceReduced ? "#FFFFFF" : "#58B4F5";
  const islandRestAccent = environment.isLuminanceReduced ? "#FFFFFF" : "#3FD19C";
  const islandMuted = environment.isLuminanceReduced ? "#CCCCCC" : "#9AA8C4";
  const bannerAccent = lightBanner ? "#1A7EC4" : islandAccent;
  const bannerRestAccent = lightBanner ? "#148F64" : islandRestAccent;
  const bannerMuted = lightBanner ? "#5A657A" : islandMuted;

  const isResting =
    props.restStartedAtMs !== null &&
    props.restEndsAtMs !== null &&
    props.restEndsAtMs > props.restStartedAtMs;
  const restRange = isResting
    ? { lower: new Date(props.restStartedAtMs!), upper: new Date(props.restEndsAtMs!) }
    : null;
  const bannerColor = isResting ? bannerRestAccent : bannerAccent;
  const islandColor = isResting ? islandRestAccent : islandAccent;
  const symbol = isResting ? "timer" : "dumbbell.fill";
  const expandedSubtitle = `${props.workoutTitle} · ${props.setLabel}`;

  return {
    banner: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ all: 14 })]}>
        <HStack>
          <Image systemName={symbol} color={bannerColor} />
          <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(bannerColor)]}>
            {props.statusLabel}
          </Text>
          <Spacer />
          <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(bannerMuted)]}>
            {props.progressLabel}
          </Text>
        </HStack>

        <HStack>
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[font({ size: 16, weight: "bold" })]}>{props.exerciseName}</Text>
            <Text modifiers={[font({ size: 13 }), foregroundStyle(bannerMuted)]}>
              {props.setLabel}
            </Text>
          </VStack>
          <Spacer />
          {restRange ? (
            <Text
              timerInterval={restRange}
              countsDown
              modifiers={[font({ size: 22, weight: "bold" }), foregroundStyle(bannerRestAccent)]}
            />
          ) : null}
        </HStack>

        {restRange ? (
          <ProgressView timerInterval={restRange} countsDown modifiers={[tint(bannerRestAccent)]} />
        ) : (
          <ProgressView value={props.progress} modifiers={[tint(bannerAccent)]} />
        )}
      </VStack>
    ),
    compactLeading: <Image systemName={symbol} color={islandColor} />,
    compactTrailing: restRange ? (
      <Text
        timerInterval={restRange}
        countsDown
        modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(islandColor)]}
      />
    ) : (
      <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(islandColor)]}>
        {props.compactProgress}
      </Text>
    ),
    minimal: <Image systemName={symbol} color={islandColor} />,
    expandedLeading: (
      <HStack spacing={6} modifiers={[padding({ leading: 8, top: 8 })]}>
        <Image systemName={symbol} color={islandColor} />
        <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(islandColor)]}>
          {props.statusLabel}
        </Text>
      </HStack>
    ),
    expandedTrailing: restRange ? (
      <Text
        timerInterval={restRange}
        countsDown
        modifiers={[
          font({ size: 14, weight: "bold" }),
          foregroundStyle(islandColor),
          padding({ trailing: 8, top: 8 }),
        ]}
      />
    ) : (
      <Text
        modifiers={[
          font({ size: 14, weight: "bold" }),
          foregroundStyle(islandColor),
          padding({ trailing: 8, top: 8 }),
        ]}
      >
        {props.compactProgress}
      </Text>
    ),
    expandedBottom: (
      <VStack alignment="leading" spacing={6} modifiers={[padding({ all: 10 })]}>
        <Text modifiers={[font({ size: 15, weight: "bold" })]}>{props.exerciseName}</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(islandMuted)]}>
          {expandedSubtitle}
        </Text>
        {restRange ? (
          <ProgressView timerInterval={restRange} countsDown modifiers={[tint(islandRestAccent)]} />
        ) : (
          <ProgressView value={props.progress} modifiers={[tint(islandAccent)]} />
        )}
      </VStack>
    ),
  };
};

export const WorkoutLiveActivity = createLiveActivity<WorkoutLiveProps>(
  "WorkoutLiveActivity",
  WorkoutLiveActivityComponent,
);
