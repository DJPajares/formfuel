import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api, as } from "./api";
import { readSaved, removeSaved, writeSaved } from "./saved";
import { currentSession } from "./supabase";

// Alerts while the app is closed (ADR 0005). The API sends new inbox activity to this phone's
// token. A phone gets them only for the person who turned them on here, and only while signed in.

const CHANNEL = "updates";
/** Still to do: the phone company must forget this phone's address. */
const FORGET_KEY = "formfuel:push-forget";

export type PushResult = "on" | "blocked" | "failed";

export const pushIsOn = (accountId: string): boolean =>
  readSaved<string>("push", accountId) !== undefined;

// In order, so signing out can't be overtaken by the token still being registered.
let last: Promise<unknown> = Promise.resolve();
function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const done = last.then(work);
  last = done.catch(() => undefined);
  return done;
}

async function register(accountId: string): Promise<boolean> {
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
    ?.eas?.projectId;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const session = await currentSession();
  if (session?.user.id !== accountId) return false;
  const res = await api.me["push-devices"].$put({ json: { token } }, as(session));
  if (!res.ok) return false;
  writeSaved("push", accountId, token);
  localStorage.removeItem(FORGET_KEY);
  return true;
}

/** Asks for the permission when needed. */
export async function turnPushOn(accountId: string, channelName: string): Promise<PushResult> {
  try {
    if (Platform.OS === "android") {
      // First: Android shows the question only once a channel exists.
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: channelName,
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    if (!(await Notifications.requestPermissionsAsync()).granted) return "blocked";
    return (await inOrder(() => register(accountId))) ? "on" : "failed";
  } catch {
    return "failed";
  }
}

/** Registers again, as the token can change and the server drops phones it couldn't reach. */
export function keepPush(accountId: string): void {
  void inOrder(async () => {
    if (pushIsOn(accountId)) await register(accountId);
  }).catch(() => undefined);
}

/** Whether alerts are off now. */
export function turnPushOff(accountId: string): Promise<boolean> {
  return inOrder(async () => {
    const token = readSaved<string>("push", accountId);
    if (token === undefined) return true;
    const session = await currentSession();
    if (session?.user.id !== accountId) return false;
    const res = await api.me["push-devices"].remove.$post({ json: { token } }, as(session));
    if (res.ok) removeSaved("push", accountId);
    return res.ok;
  }).catch(() => false);
}

const SIGN_OUT_WAIT_MS = 3000;

/** Tells the API before a sign-out, but never holds it up for long, such as offline. */
export async function dropPush(accountId: string): Promise<void> {
  await Promise.race([
    turnPushOff(accountId),
    new Promise((resolve) => setTimeout(resolve, SIGN_OUT_WAIT_MS)),
  ]);
}

/**
 * On sign-out, also when the server ended the session: this phone's address stops working, so
 * nothing about the last person shows here even when the API couldn't be told.
 */
export function forgetPush(): void {
  localStorage.setItem(FORGET_KEY, "1");
  finishForgetting();
}

/** Tries what `forgetPush` couldn't finish, such as offline. */
export function finishForgetting(): void {
  void inOrder(async () => {
    if (localStorage.getItem(FORGET_KEY) === null) return;
    // Alerts about them that already show go too.
    await Notifications.dismissAllNotificationsAsync();
    // Otherwise Expo hears of this phone's next address by itself, and the alerts go on.
    await Notifications.setAutoServerRegistrationEnabledAsync(false);
    await Notifications.unregisterForNotificationsAsync();
    localStorage.removeItem(FORGET_KEY);
  }).catch(() => undefined);
}

/** Calls back when an alert arrives while the app is open. */
export function onPush(callback: () => void): () => void {
  const listener = Notifications.addNotificationReceivedListener((notification) => {
    if (isPush(notification)) callback();
  });
  return () => listener.remove();
}

/** The alert the person last tapped and that wasn't opened yet. */
export function useTappedPush(): Notifications.NotificationResponse | null {
  const response = Notifications.useLastNotificationResponse();
  return response && isPush(response.notification) ? response : null;
}

export const clearTappedPush = () => Notifications.clearLastNotificationResponse();

const isPush = ({ request }: Notifications.Notification) => request.content.data?.open === "inbox";
