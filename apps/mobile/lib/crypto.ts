import { CryptoDigestAlgorithm, digest, getRandomValues } from "expo-crypto";

// React Native has no Web Crypto. `uuidv7` in packages/shared reads random values from
// `globalThis`, and Supabase hashes the proof key of a Google sign-in with SHA-256.
const target = globalThis as { crypto?: { getRandomValues?: unknown } };
if (!target.crypto?.getRandomValues) {
  const subtle = {
    digest: (algorithm: string, data: BufferSource) => {
      if (algorithm !== "SHA-256") throw new Error("unsupported_digest");
      return digest(CryptoDigestAlgorithm.SHA256, data);
    },
  };
  Object.defineProperty(globalThis, "crypto", {
    value: { getRandomValues, subtle },
    configurable: true,
  });
}
