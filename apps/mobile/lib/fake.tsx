import { useState } from "react";
import { Ctx } from "./account";
export function Fake({ children }: any) {
  const [view, setView] = useState("client");
  return <Ctx value={{ account: { id: "x" }, me: { data: { displayName: "Demo Coach" } }, view, canSwitch: true, switchView: setView, openView: () => {}, newHere: false, inbox: { unread: 3, seen: null, data: null, failed: true, markSeen: () => {}, refresh: async () => {}, unreadIn: (v: string) => (v === "client" ? 3 : 0) } }}>{children}</Ctx>;
}
