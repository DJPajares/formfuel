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
  const accent = environment.isLuminanceReduced ? "#FFFFFF" : "#58B4F5";
  const restAccent = environment.isLuminanceReduced ? "#FFFFFF" : "#3FD19C";
  const muted = environment.isLuminanceReduced ? "#CCCCCC" : "#9AA8C4";
  const isResting =
    props.restStartedAtMs !== null &&
    props.restEndsAtMs !== null &&
    props.restEndsAtMs > props.restStartedAtMs;
  const activeColor = isResting ? restAccent : accent;
  const symbol = isResting ? "timer" : "dumbbell.fill";
  const compactValue = isResting && props.restLabel ? props.restLabel : props.compactProgress;
  const expandedSubtitle = `${props.workoutTitle} · ${props.setLabel}`;

  return {
    banner: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ all: 14 })]}>
        <HStack>
          <Image systemName={symbol} color={activeColor} />
          <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(activeColor)]}>
            {props.statusLabel}
          </Text>
          <Spacer />
          <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(muted)]}>
            {props.progressLabel}
          </Text>
        </HStack>

        <HStack>
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[font({ size: 16, weight: "bold" })]}>{props.exerciseName}</Text>
            <Text modifiers={[font({ size: 13 }), foregroundStyle(muted)]}>{props.setLabel}</Text>
          </VStack>
          <Spacer />
          {isResting && props.restLabel ? (
            <Text modifiers={[font({ size: 22, weight: "bold" }), foregroundStyle(restAccent)]}>
              {props.restLabel}
            </Text>
          ) : null}
        </HStack>

        {isResting && props.restStartedAtMs !== null && props.restEndsAtMs !== null ? (
          <ProgressView
            timerInterval={{
              lower: new Date(props.restStartedAtMs),
              upper: new Date(props.restEndsAtMs),
            }}
            countsDown
            modifiers={[tint(restAccent)]}
          />
        ) : (
          <ProgressView value={props.progress} modifiers={[tint(accent)]} />
        )}
      </VStack>
    ),
    compactLeading: <Image systemName={symbol} color={activeColor} />,
    compactTrailing: (
      <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(activeColor)]}>
        {compactValue}
      </Text>
    ),
    minimal: <Image systemName={symbol} color={activeColor} />,
    expandedLeading: (
      <HStack spacing={6} modifiers={[padding({ leading: 8, top: 8 })]}>
        <Image systemName={symbol} color={activeColor} />
        <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(activeColor)]}>
          {props.statusLabel}
        </Text>
      </HStack>
    ),
    expandedTrailing: (
      <Text
        modifiers={[
          font({ size: 14, weight: "bold" }),
          foregroundStyle(activeColor),
          padding({ trailing: 8, top: 8 }),
        ]}
      >
        {compactValue}
      </Text>
    ),
    expandedBottom: (
      <VStack alignment="leading" spacing={6} modifiers={[padding({ all: 10 })]}>
        <Text modifiers={[font({ size: 15, weight: "bold" })]}>{props.exerciseName}</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(muted)]}>{expandedSubtitle}</Text>
        {isResting && props.restStartedAtMs !== null && props.restEndsAtMs !== null ? (
          <ProgressView
            timerInterval={{
              lower: new Date(props.restStartedAtMs),
              upper: new Date(props.restEndsAtMs),
            }}
            countsDown
            modifiers={[tint(restAccent)]}
          />
        ) : (
          <ProgressView value={props.progress} modifiers={[tint(accent)]} />
        )}
      </VStack>
    ),
  };
};

export const WorkoutLiveActivity = createLiveActivity<WorkoutLiveProps>(
  "WorkoutLiveActivity",
  WorkoutLiveActivityComponent,
);
