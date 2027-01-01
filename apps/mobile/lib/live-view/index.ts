import { requireOptionalNativeModule } from "expo";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { WorkoutLiveNotification as WorkoutLiveNotificationType } from "./android-notification";
import type { WorkoutLiveActivity as WorkoutLiveActivityType } from "./ios-activity";
import type { WorkoutLiveState } from "./types";

export type { WorkoutLiveProps, WorkoutLiveState } from "./types";

const ANDROID_NOTIFICATION_ID = "formfuel-active-workout";
const ANDROID_CHANNEL_ID = "live-workout";
const ACCENT_HEX = "#58B4F5";

interface NativeWorkoutLiveNotificationModule {
  show(payload: {
    channelName: string;
    workoutTitle: string;
    exerciseName: string;
    setLabel: string;
    progressLabel: string;
    compactProgress: string;
    progress: number;
    statusLabel: string;
    idleStatusLabel: string;
    restEndsAtMs: number | null;
    deepLinkUrl: string;
    fallbackTitle: string;
    fallbackText: string;
  }): Promise<void>;
  dismiss(): Promise<void>;
}

let nativeAndroidNotification: NativeWorkoutLiveNotificationModule | null | undefined;
function getNativeAndroidNotification(): NativeWorkoutLiveNotificationModule | null {
  if (Platform.OS !== "android") return null;
  if (nativeAndroidNotification !== undefined) return nativeAndroidNotification;
  nativeAndroidNotification =
    requireOptionalNativeModule<NativeWorkoutLiveNotificationModule>("WorkoutLiveNotification") ??
    null;
  return nativeAndroidNotification;
}

/** True when the current platform renders the rest countdown natively without a JS interval. */
export function hasNativeLiveTimer(): boolean {
  return Platform.OS === "ios" || getNativeAndroidNotification() !== null;
}

let androidChannelReady = false;
async function ensureAndroidChannel(name: string): Promise<void> {
  if (androidChannelReady) return;
  // Use DEFAULT importance (not expo-widgets' IMPORTANCE_LOW) with sound/vibration disabled so
  // Android shows the live workout card on the Lock Screen instead of hiding it as silent.
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name,
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: null,
    enableVibrate: false,
    showBadge: false,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
  androidChannelReady = true;
}

let iosActivity: typeof WorkoutLiveActivityType | null | undefined;
async function getIosActivity(): Promise<typeof WorkoutLiveActivityType | null> {
  if (Platform.OS !== "ios") return null;
  if (iosActivity !== undefined) return iosActivity;
  if (!requireOptionalNativeModule("ExpoWidgets")) {
    iosActivity = null;
    return null;
  }
  try {
    const mod = await import("./ios-activity");
    iosActivity = mod.WorkoutLiveActivity;
  } catch {
    iosActivity = null;
  }
  return iosActivity;
}

let androidNotification: typeof WorkoutLiveNotificationType | null | undefined;
async function getAndroidNotification(): Promise<typeof WorkoutLiveNotificationType | null> {
  if (Platform.OS !== "android") return null;
  if (androidNotification !== undefined) return androidNotification;
  if (!requireOptionalNativeModule("ExpoWidgets")) {
    androidNotification = null;
    return null;
  }
  try {
    const mod = await import("./android-notification");
    androidNotification = mod.WorkoutLiveNotification;
  } catch {
    androidNotification = null;
  }
  return androidNotification;
}

// Serialized queue so rapid taps (e.g. completing a set then immediately finishing) never race.
let queue: Promise<unknown> = Promise.resolve();
function inOrder(work: () => Promise<unknown>): void {
  queue = queue.then(work).catch(() => undefined);
}

/**
 * Starts or updates the platform live view for an in-progress workout:
 * - iOS: Lock Screen & Dynamic Island Live Activity (`expo-widgets` / ActivityKit).
 * - Android: Native Chronometer ongoing notification (`WorkoutLiveNotification`), falling back to
 *   `expo-widgets` on older binaries that don't include the native module yet.
 *
 * Fails silently when native modules aren't linked or notifications are off, so live workout
 * logging is never interrupted.
 */
export function syncWorkoutLiveView(state: WorkoutLiveState): void {
  inOrder(async () => {
    const activity = await getIosActivity();
    if (activity) {
      const existing = activity.getInstances();
      if (existing.length > 0) {
        const [first, ...extras] = existing;
        await first!.update(state.props);
        for (const extra of extras) {
          await extra.end("immediate");
        }
      } else {
        activity.start(state.props, state.deepLinkUrl);
      }
      return;
    }

    const nativeAndroid = getNativeAndroidNotification();
    if (nativeAndroid) {
      await nativeAndroid.show({
        channelName: state.channelName,
        workoutTitle: state.props.workoutTitle,
        exerciseName: state.props.exerciseName,
        setLabel: state.props.setLabel,
        progressLabel: state.props.progressLabel,
        compactProgress: state.props.compactProgress,
        progress: state.props.progress,
        statusLabel: state.props.statusLabel,
        idleStatusLabel: state.idleStatusLabel,
        restEndsAtMs: state.props.restEndsAtMs,
        deepLinkUrl: state.deepLinkUrl,
        fallbackTitle: state.fallbackTitle,
        fallbackText: state.fallbackText,
      });
      return;
    }

    const notification = await getAndroidNotification();
    if (notification) {
      await ensureAndroidChannel(state.channelName);
      const options = {
        channelId: ANDROID_CHANNEL_ID,
        ongoing: true,
        autoCancel: false,
        alertOnlyOnce: true,
        title: state.fallbackTitle,
        text: state.fallbackText,
        url: state.deepLinkUrl,
        color: ACCENT_HEX,
      };
      const active = await notification.get(ANDROID_NOTIFICATION_ID);
      if (active) {
        await active.update(state.props, options);
      } else {
        await notification.post(state.props, {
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
    const activity = await getIosActivity();
    if (activity) {
      const existing = activity.getInstances();
      for (const instance of existing) {
        await instance.end("immediate");
      }
      return;
    }

    const nativeAndroid = getNativeAndroidNotification();
    if (nativeAndroid) {
      await nativeAndroid.dismiss();
      return;
    }

    const notification = await getAndroidNotification();
    if (notification) {
      await notification.cancelAll();
    }
  });
}
