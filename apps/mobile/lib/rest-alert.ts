import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

// The alert at the end of a rest or a timed set is a local notification the phone itself holds, so
// it needs no signal and no running app (ADR 0004). One at a time: a new one replaces the last.

const CHANNEL = "rest";
const ID = "rest";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Whether the phone will alert on time: "late" without Android's exact alarm permission. */
export type AlertState = "exact" | "late" | "off";

export async function alertState(): Promise<AlertState> {
  if (!(await Notifications.getPermissionsAsync()).granted) return "off";
  return (await Notifications.getExactAlarmPermissionsAsync()).granted ? "exact" : "late";
}

/** Asks for notifications; Android shows the question only once a channel exists. */
export async function allowAlerts(channelName: string): Promise<void> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: channelName,
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 300, 150, 300],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }
  await Notifications.requestPermissionsAsync();
}

/** Opens the system setting; Android 14 and later leave exact alarms off. */
export async function askForExactAlerts(): Promise<void> {
  await Notifications.requestExactAlarmPermissionsAsync();
}

// In order, so a skip right after a rest starts can't be overtaken by the alert being set.
let last: Promise<unknown> = Promise.resolve();
const inOrder = (work: () => Promise<unknown>) => {
  // Without an alert the timer on screen still works.
  last = last.then(work).catch(() => undefined);
};

async function cancel() {
  await Notifications.cancelScheduledNotificationAsync(ID);
  await Notifications.dismissNotificationAsync(ID);
}

export function setRestAlert(alert: { endsAt: number; title: string; body: string }): void {
  inOrder(async () => {
    await cancel();
    if (alert.endsAt <= Date.now()) return;
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: { title: alert.title, body: alert.body, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: alert.endsAt,
        channelId: CHANNEL,
      },
    });
  });
}

/** Drops the alert, also when it is already showing. */
export function cancelRestAlert(): void {
  inOrder(cancel);
}
