/**
 * A client's week runs Monday to Sunday in their time zone (PRD §8), so a stored zone must be an
 * IANA name that both JavaScript and Postgres read the same way.
 *
 * Validated with `Intl.DateTimeFormat`, not `Intl.supportedValuesOf`, which lists one name per
 * zone (on Node often the old one) and would reject current names like `Asia/Ho_Chi_Minh`.
 * Offsets like `+05:30` are rejected: Intl accepts them, but Postgres reads them with the sign
 * reversed (POSIX style).
 */
export function isTimeZone(value: string): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(value) || value.length > 64) return false;
  try {
    return Boolean(
      new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone,
    );
  } catch {
    return false;
  }
}
