// oxlint-disable-next-line import/no-unassigned-import -- sets up globalThis.crypto before the app
import "./lib/crypto";
// oxlint-disable-next-line import/no-unassigned-import -- before any message is formatted
import "./lib/plural-rules";
import "./global.css";
import { registerRootComponent } from "expo";
import { App } from "./app";

registerRootComponent(App);
