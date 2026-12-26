/**
 * The phone's bottom bar, drawn the same on the web and in the app: a rounded bar with a notch in
 * its top edge, and the current tab's circle resting in it. All in px.
 */
export const NAV_BAR = {
  height: 64,
  radius: 20,
  /** Space beside and under the bar. */
  gap: 12,
  /** Inside the bar, left and right of the tabs, so the notch stays clear of the corners. */
  padding: 20,
  maxWidth: 448,
  circle: 48,
  /** How far the circle stands out above the bar. */
  rise: 18,
  /** How far the current tab's icon moves up, from its place over the label into the circle. */
  lift: 14,
} as const;

const NOTCH_GAP = 6;
const SHOULDER = 12;
const HALF = 480;
const TALL = 136;

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * The bar's surface with the notch in the middle of its top edge. It is much wider and taller than
 * a bar, which clips it, so moving it sideways moves the notch, and moving it up by `away` leaves
 * the top edge straight. `inset` draws it for a bar that much smaller on every side: one over the
 * other makes an even outline.
 */
function notch(inset: number): string {
  const r = NAV_BAR.circle / 2 + NOTCH_GAP + inset;
  const s = SHOULDER - inset;
  // The circle's middle, and the shoulders' middles, which touch both the top edge and the notch.
  const cy = NAV_BAR.circle / 2 - NAV_BAR.rise - inset;
  const dx = Math.sqrt((r + s) ** 2 - (s - cy) ** 2);
  const touchX = round((dx * r) / (r + s));
  const touchY = round(cy + ((s - cy) * r) / (r + s));
  const edge = round(dx);
  return [
    `M${-HALF} 0H${-edge}`,
    `A${s} ${s} 0 0 1 ${-touchX} ${touchY}`,
    `A${r} ${r} 0 0 0 ${touchX} ${touchY}`,
    `A${s} ${s} 0 0 1 ${edge} 0`,
    `H${HALF}V${TALL}H${-HALF}Z`,
  ].join("");
}

export const NAV_NOTCH = {
  width: HALF * 2,
  height: TALL,
  viewBox: `${-HALF} 0 ${HALF * 2} ${TALL}`,
  outline: notch(0),
  surface: notch(1),
  /** How far up it goes when no tab is current. */
  away: 60,
} as const;
