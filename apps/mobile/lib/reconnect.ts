import * as Network from "expo-network";
import { AppState } from "react-native";
import { onTokenRenewed } from "./supabase";

/**
 * Calls back whenever the server may be reachable again: the phone is back online, the app is back
 * on screen, or the login token was renewed. Returns a cleanup.
 */
export function onReconnect(callback: () => void): () => void {
  // Android repeats this event while online, so only the first one and going from offline to online
  // count. It sends none when the app starts offline.
  let online = false;
  const network = Network.addNetworkStateListener(({ isInternetReachable }) => {
    if (isInternetReachable && !online) callback();
    online = isInternetReachable ?? false;
  });
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "active") callback();
  });
  // Back online with an expired token, the first try can fail until Supabase renews the token.
  const stopRenewals = onTokenRenewed(callback);
  return () => {
    network.remove();
    appState.remove();
    stopRenewals();
  };
}
