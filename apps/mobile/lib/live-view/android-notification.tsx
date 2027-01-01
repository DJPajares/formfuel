import { Column, LinearProgressIndicator, Row, Text } from "@expo/ui/jetpack-compose";
import {
  fillMaxWidth,
  height,
  padding,
  paddingAll,
  weight,
} from "@expo/ui/jetpack-compose/modifiers";
import { createCustomNotification, type CustomNotificationEnvironment } from "expo-widgets";
import type { WorkoutLiveProps } from "./types";

/**
 * Android live ongoing workout notification (PRD §9.1), rendered via Jetpack Compose RemoteViews.
 * Shows the active exercise, set, rest timer countdown, and session progress bar on the Lock
 * Screen and notification shade.
 */
const WorkoutLiveNotificationComponent = (
  props: WorkoutLiveProps,
  environment: CustomNotificationEnvironment,
) => {
  "widget";
  const dark = environment.colorScheme === "dark";
  const fg = dark ? "#F4F6FA" : "#161B26";
  const muted = dark ? "#9AA8C4" : "#5A657A";
  const isResting = props.restLabel.length > 0;
  const accent = isResting ? (dark ? "#3FD19C" : "#148F64") : dark ? "#58B4F5" : "#1A7EC4";
  const track = dark ? "#2E3A59" : "#DDD6C8";
  const rightBadge = isResting ? props.restLabel : props.compactProgress;
  const collapsedSubtitle = `${props.statusLabel} · ${props.setLabel}`;
  const expandedSubtitle = `${props.workoutTitle} · ${props.setLabel}`;

  return {
    collapsed: (
      <Column modifiers={[fillMaxWidth()]}>
        <Row
          modifiers={[fillMaxWidth()]}
          horizontalArrangement="spaceBetween"
          verticalAlignment="center"
        >
          <Text
            color={fg}
            maxLines={1}
            overflow="ellipsis"
            modifiers={[weight(1), padding(0, 0, 8, 0)]}
            style={{ fontSize: 14, fontWeight: "bold" }}
          >
            {props.exerciseName}
          </Text>
          <Text color={accent} maxLines={1} style={{ fontSize: 14, fontWeight: "bold" }}>
            {rightBadge}
          </Text>
        </Row>
        <Row
          modifiers={[fillMaxWidth(), padding(0, 2, 0, 0)]}
          horizontalArrangement="spaceBetween"
          verticalAlignment="center"
        >
          <Text
            color={muted}
            maxLines={1}
            overflow="ellipsis"
            modifiers={[weight(1), padding(0, 0, 8, 0)]}
            style={{ fontSize: 12 }}
          >
            {collapsedSubtitle}
          </Text>
          {isResting ? (
            <Text color={muted} maxLines={1} style={{ fontSize: 12, fontWeight: "600" }}>
              {props.compactProgress}
            </Text>
          ) : null}
        </Row>
      </Column>
    ),
    expanded: (
      <Column modifiers={[fillMaxWidth(), paddingAll(12)]}>
        <Row
          modifiers={[fillMaxWidth()]}
          horizontalArrangement="spaceBetween"
          verticalAlignment="center"
        >
          <Text
            color={accent}
            maxLines={1}
            overflow="ellipsis"
            modifiers={[weight(1), padding(0, 0, 8, 0)]}
            style={{ fontSize: 12, fontWeight: "bold" }}
          >
            {props.statusLabel}
          </Text>
          <Text color={muted} maxLines={1} style={{ fontSize: 12, fontWeight: "600" }}>
            {props.progressLabel}
          </Text>
        </Row>
        <Row
          modifiers={[fillMaxWidth(), padding(0, 6, 0, 2)]}
          horizontalArrangement="spaceBetween"
          verticalAlignment="center"
        >
          <Text
            color={fg}
            maxLines={1}
            overflow="ellipsis"
            modifiers={[weight(1), padding(0, 0, 8, 0)]}
            style={{ fontSize: 17, fontWeight: "bold" }}
          >
            {props.exerciseName}
          </Text>
          {isResting ? (
            <Text color={accent} maxLines={1} style={{ fontSize: 18, fontWeight: "bold" }}>
              {props.restLabel}
            </Text>
          ) : null}
        </Row>
        <Text color={muted} maxLines={1} overflow="ellipsis" style={{ fontSize: 13 }}>
          {expandedSubtitle}
        </Text>
        <Row modifiers={[fillMaxWidth(), padding(0, 10, 0, 0)]}>
          <LinearProgressIndicator
            progress={props.progress}
            color={accent}
            trackColor={track}
            modifiers={[fillMaxWidth(), height(6)]}
          />
        </Row>
      </Column>
    ),
  };
};

export const WorkoutLiveNotification = createCustomNotification<WorkoutLiveProps>(
  "WorkoutLiveNotification",
  WorkoutLiveNotificationComponent,
);
