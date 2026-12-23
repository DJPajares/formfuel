import { getRandomValues } from "expo-crypto";

// React Native has no Web Crypto, which `uuidv7` in packages/shared reads from `globalThis`.
const target = globalThis as { crypto?: { getRandomValues?: unknown } };
if (!target.crypto?.getRandomValues) {
  Object.defineProperty(globalThis, "crypto", { value: { getRandomValues }, configurable: true });
}
