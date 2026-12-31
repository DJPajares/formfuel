import { Platform } from "react-native";
import { WorkoutLiveNotification } from "./android-notification";
import { WorkoutLiveActivity } from "./ios-activity";
import type { WorkoutLiveState } from "./types";

export type { WorkoutLiveProps, WorkoutLiveState } from "./types";

const ANDROID_NOTIFICATION_ID = "formfuel-active-workout";
const ACCENT_HEX = "#58B4F5";

// Serialized queue so rapid taps (e.g. completing a set then immediately finishing) never race.
let queue: Promise<unknown> = Promise.resolve();
function inOrder(work: () => Promise<unknown>): void {
  queue = queue.then(work).catch(() => undefined);
}

/**
 * Starts or updates the platform live view for an in-progress workout:
 * - iOS: Lock Screen & Dynamic Island Live Activity (`expo-widgets` / ActivityKit).
 * - Android: Ongoing custom Jetpack Compose live notification (`expo-widgets`).
 *
 * Fails silently when the native module isn't linked (older binaries) or notifications are off, so
 * live workout logging is never interrupted.
 */
export function syncWorkoutLiveView(state: WorkoutLiveState): void {
  inOrder(async () => {
    if (Platform.OS === "ios") {
      const existing = WorkoutLiveActivity.getInstances();
      if (existing.length > 0) {
        const [first, ...extras] = existing;
        await first!.update(state.props);
        for (const extra of extras) {
          await extra.end("immediate");
        }
      } else {
        WorkoutLiveActivity.start(state.props, state.deepLinkUrl);
      }
      return;
    }

    if (Platform.OS === "android") {
      const options = {
        ongoing: true,
        autoCancel: false,
        alertOnlyOnce: true,
        title: state.fallbackTitle,
        text: state.fallbackText,
        url: state.deepLinkUrl,
        color: ACCENT_HEX,
      };
      const active = await WorkoutLiveNotification.get(ANDROID_NOTIFICATION_ID);
      if (active) {
        await active.update(state.props, options);
      } else {
        await WorkoutLiveNotification.post(state.props, {
          id: ANDROID_NOTIFICATION_ID,
          ...options,
        });
      }
    }
  });
}

/** Dismisses any active iOS Live Activity or Android ongoing workout notification. */
export function endWorkoutLiveView(): void {
  inOrder(async () => {
    if (Platform.OS === "ios") {
      const existing = WorkoutLiveActivity.getInstances();
      for (const instance of existing) {
        await instance.end("immediate");
      }
      return;
    }

    if (Platform.OS === "android") {
      await WorkoutLiveNotification.cancelAll();
    }
  });
}
