// oxlint-disable-next-line import/no-unassigned-import -- sets up globalThis.crypto before the app
import "./lib/crypto";
import "./global.css";
import { registerRootComponent } from "expo";
import { App } from "./app";

registerRootComponent(App);
