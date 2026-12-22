import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { type AlertMode, deleteRest, saveAlertTime, saveRest } from "./db";

// The rest alert is a local notification the phone itself holds, so it needs no signal and no
// running app. Each rest's id is its notification's id.

const CHANNEL = "rest";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Asks for notifications; Android shows the question only once a channel exists. */
export async function allowAlerts(channelName: string): Promise<boolean> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: channelName,
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 300, 150, 300],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function exactAlertsAllowed(): Promise<boolean> {
  return (await Notifications.getExactAlarmPermissionsAsync()).granted;
}

/** Opens the system setting; Android 14 and later leave exact alarms off. */
export async function askForExactAlerts(): Promise<void> {
  await Notifications.requestExactAlarmPermissionsAsync();
}

export async function startRest(
  seconds: number,
  mode: AlertMode,
  text: { title: string; body: string },
): Promise<void> {
  const endsAt = Date.now() + seconds * 1000;
  const id = saveRest(seconds, endsAt, mode);
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { ...text, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: endsAt,
        channelId: CHANNEL,
        delivery: mode === "alarm" ? "alarmClock" : "bestEffort",
      },
    });
  } catch (error) {
    deleteRest(id);
    throw error;
  }
}

export async function skipRest(id: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(id);
  deleteRest(id);
}

export async function cancelAlerts(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** The rests whose alert the phone still has to raise. */
export async function pendingAlerts(): Promise<ReadonlySet<string>> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  return new Set(scheduled.map(({ identifier }) => identifier));
}

const record = ({ request, date }: Notifications.Notification) =>
  saveAlertTime(request.identifier, date);

/** Saves when each alert went off, from those still in the tray and the one last tapped. */
export async function collectAlertTimes(): Promise<void> {
  for (const shown of await Notifications.getPresentedNotificationsAsync()) record(shown);
  const tapped = Notifications.getLastNotificationResponse();
  if (tapped) record(tapped.notification);
}

/** Calls back after an alert goes off while the app is running, or is tapped. */
export function onAlert(callback: () => void): () => void {
  const received = Notifications.addNotificationReceivedListener((notification) => {
    record(notification);
    callback();
  });
  const tapped = Notifications.addNotificationResponseReceivedListener((response) => {
    record(response.notification);
    callback();
  });
  return () => {
    received.remove();
    tapped.remove();
  };
}
