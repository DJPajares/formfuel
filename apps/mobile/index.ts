// oxlint-disable-next-line import/no-unassigned-import -- sets up globalThis.crypto before the app
import "./lib/crypto";
// oxlint-disable-next-line import/no-unassigned-import -- before any code sorts
import "./lib/array-sort";
// oxlint-disable-next-line import/no-unassigned-import -- before any message is formatted
import "./lib/plural-rules";
import "./global.css";
// oxlint-disable-next-line import/no-unassigned-import -- starts the app from the `app` folder
import "expo-router/entry";
