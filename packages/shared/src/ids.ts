/**
 * Client-generated ids for offline-capable records (PRD §20.1): UUIDv7 (RFC 9562), so ids sort
 * by creation time to the millisecond (ids from the same millisecond order randomly) and a
 * replayed sync upserts the same row instead of creating a duplicate.
 */
// Web Crypto exists in browsers and Node 19+; packages/shared has no DOM or Node types.
const webCrypto = (
  globalThis as unknown as { crypto: { getRandomValues<T extends Uint8Array>(array: T): T } }
).crypto;

export function uuidv7(now: number = Date.now(), random?: Uint8Array): string {
  const bytes = new Uint8Array(16);
  const rand = random ?? webCrypto.getRandomValues(new Uint8Array(10));
  if (rand.length < 10) throw new RangeError("uuidv7 needs at least 10 random bytes");

  // 48-bit big-endian Unix timestamp in milliseconds.
  let ms = Math.floor(now);
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ms % 256;
    ms = Math.floor(ms / 256);
  }
  bytes.set(rand.subarray(0, 10), 6);
  bytes[6] = 0x70 | ((bytes[6] ?? 0) & 0x0f); // version 7
  bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f); // variant 10

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * When a UUIDv7 was made, in epoch milliseconds on the device that made it, or null for an id
 * that isn't a UUIDv7.
 */
export function uuidv7Time(id: string): number | null {
  const hex = id.replace(/-/g, "");
  if (!/^[0-9a-f]{32}$/i.test(hex) || hex[12] !== "7") return null;
  return Number.parseInt(hex.slice(0, 12), 16);
}
