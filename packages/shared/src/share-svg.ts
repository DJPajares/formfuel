import { muscleMapDetail, muscleMapFibres, muscleMapPaths } from "./muscle-map";
import type { Muscle } from "./muscles";
import {
  questStats,
  SHARE_FORMAT_DIMENSIONS,
  type ShareFormat,
  type ShareOptions,
  type SharePayload,
  type ShareTone,
  type VolumeThingKey,
  volumeComparison,
} from "./share";

/** Localized copy passed in from next-intl / use-intl so zero user-facing text is hard-coded. */
export interface ShareSvgCopy {
  brand: string;
  tagline: string;
  progressTitle: string;
  workoutComplete: string;
  questComplete: string;
  receiptTitle: string;
  receiptCostLabel: string;
  receiptCostValue: string;
  receiptBalanceLabel: string;
  receiptBalanceValue: string;
  receiptThanks: string;
  receiptPrTag: string;
  durationLabel: string;
  durationValue: string;
  setsLabel: string;
  setsValue: string;
  setsShortValue: string;
  formatSetsCount: (count: number) => string;
  volumeLabel: string;
  volumeValue: string;
  prsLabel: string;
  prsValue: string;
  prsSummary: string;
  workoutsLabel: string;
  workoutsValue: string;
  streakLabel: string;
  streakValue: string;
  bestStreakLabel: string;
  bestStreakValue: string;
  levelLabel: string;
  xpLabel: string;
  rankLabel: string;
  badges: readonly string[];
  funEyebrow: string;
  funHeadline: string;
  funSubline: string;
  funFallbackHeadline: string;
  funFallbackSubline: string;
  coachedBy?: string;
  dateLabel: string;
  musclesWorked: string;
  consistencyHeading: string;
  topPrsHeading: string;
}

interface Palette {
  bg: string;
  bgGlow: string;
  surface: string;
  surfaceRaised: string;
  border: string;
  fg: string;
  muted: string;
  primary: string;
  primarySoft: string;
  accent: string;
  pr: string;
  success: string;
  muscleBody: string;
  muscleIdle: string;
  muscleGroove: string;
  muscleSecondary: string;
  musclePrimary: string;
}

// Hex equivalents of FormFuel's dark & light tokens so every SVG rasterizer (browser Canvas +
// iOS/Android react-native-svg toDataURL) renders identically.
const PALETTES: Record<ShareTone, Palette> = {
  dark: {
    bg: "#0F1422",
    bgGlow: "#192642",
    surface: "#171F33",
    surfaceRaised: "#212B44",
    border: "#2E3A59",
    fg: "#F4F6FA",
    muted: "#9AA8C4",
    primary: "#58B4F5",
    primarySoft: "#1B3552",
    accent: "#A88BFF",
    pr: "#F5C84C",
    success: "#3FD19C",
    muscleBody: "#27324D",
    muscleIdle: "#364466",
    muscleGroove: "#1B2338",
    muscleSecondary: "#4F83B8",
    musclePrimary: "#58B4F5",
  },
  light: {
    bg: "#F3EFE8",
    bgGlow: "#E5DFD3",
    surface: "#FCFBF8",
    surfaceRaised: "#EFEAE0",
    border: "#DDD6C8",
    fg: "#161B26",
    muted: "#5A657A",
    primary: "#1A7EC4",
    primarySoft: "#DDF0FC",
    accent: "#6D4FD9",
    pr: "#C88A04",
    success: "#148F64",
    muscleBody: "#E1D9C8",
    muscleIdle: "#CCC3B0",
    muscleGroove: "#B2A997",
    muscleSecondary: "#6181C6",
    musclePrimary: "#2F5CE0",
  },
};

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace";

function esc(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * Draws FormFuel's full anatomical muscle illustration (same paths, groove strokes, muscle-fibre
 * texture, and face/hand/foot detail as `MuscleFigure` with `large={true}`), scaled into a target box.
 */
function renderMuscleGroup(
  primary: readonly Muscle[],
  secondary: readonly Muscle[],
  palette: Palette,
  x: number,
  y: number,
  width: number,
  height: number,
): string {
  const paths = muscleMapPaths(primary, secondary);
  const fibres = muscleMapFibres();
  const detail = muscleMapDetail();
  // Matches MuscleFigure's CLOSE_VIEWBOX ("55 0 290 268"): hand tip to hand tip.
  const scale = Math.min(width / 290, height / 268);
  const dx = x + (width - 290 * scale) / 2 - 55 * scale;
  const dy = y + (height - 268 * scale) / 2;
  const clipDefs =
    fibres.length > 0
      ? `<defs>${fibres
          .map(({ clip: d }, i) => `<clipPath id="share-fibre-${i}"><path d="${d}" /></clipPath>`)
          .join("")}</defs>`
      : "";
  const fibreLayers = fibres
    .map(
      ({ dark, light }, i) =>
        `<g clip-path="url(#share-fibre-${i})" fill="none" stroke-width="0.2">` +
        `<path d="${dark}" stroke="#000" stroke-opacity="0.2" />` +
        `<path d="${light}" stroke="#fff" stroke-opacity="0.16" />` +
        `</g>`,
    )
    .join("");
  return `${clipDefs}<g transform="translate(${dx.toFixed(1)}, ${dy.toFixed(1)}) scale(${scale.toFixed(4)})">
    <path d="${paths.body}" fill="${palette.muscleBody}" />
    <g stroke="${palette.muscleGroove}" stroke-width="0.4" stroke-linejoin="round">
      <path d="${paths.idle}" fill="${palette.muscleIdle}" />
      ${paths.secondary ? `<path d="${paths.secondary}" fill="${palette.muscleSecondary}" />` : ""}
      ${paths.primary ? `<path d="${paths.primary}" fill="${palette.musclePrimary}" />` : ""}
    </g>
    ${fibreLayers}
    <path d="${detail.dark}" fill="#000" opacity="0.16" />
    <path d="${detail.light}" fill="#fff" opacity="0.13" />
    <path d="${detail.lines}" fill="none" stroke="#000" stroke-width="0.35" stroke-linecap="round" opacity="0.35" />
  </g>`;
}

/** Playful vector emblem for each real-world weight comparison object. */
function renderFunEmblem(
  key: VolumeThingKey | null,
  color: string,
  cx: number,
  cy: number,
): string {
  // Simple, clean geometric badge icons that render crisply on every SVG engine.
  const icon = (() => {
    switch (key) {
      case "goldenRetriever":
        return `<circle cx="0" cy="4" r="38" fill="${color}" opacity="0.18"/>
          <path d="M-28 -10 C-36 -26 -20 -36 -10 -20 L10 -20 C20 -36 36 -26 28 -10 C32 8 20 26 0 26 C-20 26 -32 8 -28 -10 Z" fill="${color}"/>
          <circle cx="-11" cy="-2" r="4" fill="#0F1422"/><circle cx="11" cy="-2" r="4" fill="#0F1422"/>
          <ellipse cx="0" cy="9" rx="7" ry="5" fill="#0F1422"/>`;
      case "grandPiano":
        return `<path d="M-40 24 L-40 -26 C-40 -34 -14 -34 -4 -18 C6 -2 38 -6 38 14 L38 24 Z" fill="${color}"/>
          <rect x="-32" y="10" width="64" height="10" rx="2" fill="#0F1422"/>`;
      case "compactCar":
        return `<path d="M-44 10 L-36 -10 C-32 -20 -20 -24 0 -24 C20 -24 30 -18 36 -8 L46 4 L46 18 L-44 18 Z" fill="${color}"/>
          <circle cx="-24" cy="20" r="11" fill="#0F1422" stroke="${color}" stroke-width="5"/>
          <circle cx="24" cy="20" r="11" fill="#0F1422" stroke="${color}" stroke-width="5"/>`;
      case "elephant":
        return `<rect x="-34" y="-22" width="54" height="40" rx="18" fill="${color}"/>
          <circle cx="20" cy="-10" r="16" fill="${color}"/>
          <path d="M32 -4 C42 0 42 20 34 24" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round"/>
          <rect x="-26" y="12" width="12" height="18" rx="4" fill="${color}"/>
          <rect x="4" y="12" width="12" height="18" rx="4" fill="${color}"/>`;
      case "cityBus":
        return `<rect x="-46" y="-22" width="92" height="42" rx="10" fill="${color}"/>
          <rect x="-36" y="-12" width="20" height="14" rx="3" fill="#0F1422"/>
          <rect x="-10" y="-12" width="20" height="14" rx="3" fill="#0F1422"/>
          <rect x="16" y="-12" width="20" height="14" rx="3" fill="#0F1422"/>
          <circle cx="-26" cy="22" r="9" fill="#0F1422" stroke="${color}" stroke-width="4"/>
          <circle cx="26" cy="22" r="9" fill="#0F1422" stroke="${color}" stroke-width="4"/>`;
      case "blueWhale":
        return `<path d="M-46 6 C-46 -18 -14 -28 16 -18 C32 -12 40 -2 46 8 C34 18 14 22 -12 22 C-34 22 -46 16 -46 6 Z" fill="${color}"/>
          <path d="M38 4 L52 -12 L48 6 L56 16 Z" fill="${color}"/>`;
      default:
        return `<circle cx="0" cy="0" r="34" fill="${color}" opacity="0.18"/>
          <path d="M-24 2 L-8 18 L26 -18" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
  })();
  return `<g transform="translate(${cx}, ${cy})">${icon}</g>`;
}

function statPills(
  stats: readonly { label: string; value: string; accent?: string }[],
  palette: Palette,
  x: number,
  y: number,
  totalWidth: number,
  height: number,
): string {
  const gap = 20;
  const count = Math.max(1, stats.length);
  const cellW = (totalWidth - gap * (count - 1)) / count;
  return stats
    .map((stat, i) => {
      const cx = x + i * (cellW + gap);
      const valColor = stat.accent ?? palette.fg;
      return `<g>
        <rect x="${cx}" y="${y}" width="${cellW}" height="${height}" rx="28" fill="${palette.surface}" stroke="${palette.border}" stroke-width="2" />
        <text x="${cx + 28}" y="${y + 48}" fill="${palette.muted}" font-family="${FONT}" font-size="24" font-weight="600">${esc(stat.label)}</text>
        <text x="${cx + 28}" y="${y + height - 30}" fill="${valColor}" font-family="${FONT}" font-size="44" font-weight="800">${esc(clip(stat.value, 14))}</text>
      </g>`;
    })
    .join("");
}

function brandFooter(
  palette: Palette,
  copy: ShareSvgCopy,
  showCoach: boolean,
  width: number,
  y: number,
): string {
  const coach = showCoach && copy.coachedBy ? copy.coachedBy : null;
  return `<g>
    <circle cx="88" cy="${y - 10}" r="14" fill="${palette.primary}" />
    <text x="118" y="${y}" fill="${palette.fg}" font-family="${FONT}" font-size="30" font-weight="800" letter-spacing="-0.5">${esc(copy.brand)}</text>
    ${
      coach
        ? `<text x="${width - 72}" y="${y}" text-anchor="end" fill="${palette.muted}" font-family="${FONT}" font-size="24" font-weight="600">${esc(clip(coach, 38))}</text>`
        : ""
    }
  </g>`;
}

/**
 * Renders any Share Studio template + format into a self-contained SVG string ready for:
 * - Web live preview & Canvas PNG export
 * - Mobile `<SvgXml>` preview & `toDataURL` PNG export
 */
export function renderShareCardSvg(
  payload: SharePayload,
  options: ShareOptions,
  copy: ShareSvgCopy,
): string {
  const effectiveFormat: Exclude<ShareFormat, "text"> =
    options.format === "text" ? "square" : options.format;
  const { width, height } = SHARE_FORMAT_DIMENSIONS[effectiveFormat];
  const palette = PALETTES[options.tone];
  const isStory = effectiveFormat === "story";
  const footerY = height - (isStory ? 116 : 76);
  const pad = 72;
  const innerW = width - pad * 2;
  const title = payload.kind === "workout" ? payload.title : copy.progressTitle;

  const coreStats =
    payload.kind === "workout"
      ? [
          { label: copy.durationLabel, value: copy.durationValue },
          { label: copy.setsLabel, value: copy.setsValue },
          ...(options.showWeights && payload.volumeKg > 0
            ? [{ label: copy.volumeLabel, value: copy.volumeValue }]
            : [{ label: copy.prsLabel, value: copy.prsValue, accent: palette.pr }]),
        ]
      : [
          { label: copy.workoutsLabel, value: copy.workoutsValue },
          { label: copy.streakLabel, value: copy.streakValue, accent: palette.primary },
          { label: copy.bestStreakLabel, value: copy.bestStreakValue, accent: palette.pr },
        ];

  // 1. TRANSPARENT STORY STICKER (for pasting over photos/videos on IG Stories, Posts, & TikTok)
  if (options.template === "sticker" || effectiveFormat === "sticker") {
    const fg = options.tone === "light" ? "#161B26" : "#FFFFFF";
    const sub = options.tone === "light" ? "#475569" : "#D6E2F5";
    const pillBg = options.tone === "light" ? "rgba(255,255,255,0.88)" : "rgba(15,20,34,0.78)";
    const pillStroke = options.tone === "light" ? "rgba(22,27,38,0.16)" : "rgba(255,255,255,0.22)";
    const cardH = 840;
    const cardY = Math.round((height - cardH) / 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect x="64" y="${cardY}" width="${width - 128}" height="${cardH}" rx="56" fill="${pillBg}" stroke="${pillStroke}" stroke-width="3" />
      <text x="120" y="${cardY + 90}" fill="${palette.primary}" font-family="${FONT}" font-size="28" font-weight="800" letter-spacing="2">${esc(copy.brand.toUpperCase())}</text>
      <text x="${width - 120}" y="${cardY + 90}" text-anchor="end" fill="${sub}" font-family="${FONT}" font-size="26" font-weight="600">${esc(copy.dateLabel)}</text>
      <text x="120" y="${cardY + 166}" fill="${fg}" font-family="${FONT}" font-size="56" font-weight="800">${esc(clip(title, 24))}</text>
      ${renderMuscleGroup(payload.primaryMuscles, payload.secondaryMuscles, palette, 120, cardY + 200, width - 240, 360)}
      ${coreStats
        .map((s, i) => {
          const colW = (width - 240) / coreStats.length;
          const cx = 120 + i * colW + colW / 2;
          return `<g>
            <text x="${cx}" y="${cardY + 648}" text-anchor="middle" fill="${sub}" font-family="${FONT}" font-size="24" font-weight="600">${esc(s.label)}</text>
            <text x="${cx}" y="${cardY + 708}" text-anchor="middle" fill="${s.accent ?? fg}" font-family="${FONT}" font-size="48" font-weight="800">${esc(clip(s.value, 12))}</text>
          </g>`;
        })
        .join("")}
      ${
        options.showCoach && copy.coachedBy
          ? `<text x="${width / 2}" y="${cardY + 790}" text-anchor="middle" fill="${sub}" font-family="${FONT}" font-size="26" font-weight="600">${esc(clip(copy.coachedBy, 36))}</text>`
          : ""
      }
    </svg>`;
  }

  // 2. GYM RECEIPT THEME (thermal paper receipt aesthetic)
  if (options.template === "receipt") {
    const paper = "#FAF7F0";
    const ink = "#1B1E26";
    const dim = "#5E6472";
    const receiptX = 110;
    const receiptW = width - 220;
    const receiptY = isStory ? 200 : 88;
    const receiptH = height - receiptY * 2;
    const teeth = 22;
    const step = receiptW / teeth;
    const topEdge = Array.from({ length: teeth }, (_, i) => {
      const x1 = receiptX + i * step;
      return `L${(x1 + step / 2).toFixed(1)} ${receiptY - 14} L${(x1 + step).toFixed(1)} ${receiptY}`;
    }).join(" ");
    const botY = receiptY + receiptH;
    const botEdge = Array.from({ length: teeth }, (_, i) => {
      const x1 = receiptX + receiptW - i * step;
      return `L${(x1 - step / 2).toFixed(1)} ${botY + 14} L${(x1 - step).toFixed(1)} ${botY}`;
    }).join(" ");
    const paperPath = `M${receiptX} ${receiptY} ${topEdge} L${receiptX + receiptW} ${botY} ${botEdge} Z`;

    const rows: { left: string; right: string }[] =
      payload.kind === "workout"
        ? options.showExercises && payload.exercises.length > 0
          ? payload.exercises.slice(0, isStory ? 8 : 5).map((ex) => ({
              left: clip(ex.name.toUpperCase(), 24),
              right:
                options.showWeights && ex.topSetLabel
                  ? clip(ex.topSetLabel, 14)
                  : clip(copy.formatSetsCount(ex.sets).toUpperCase(), 14),
            }))
          : coreStats.map((s) => ({ left: s.label.toUpperCase(), right: s.value.toUpperCase() }))
        : [
            ...coreStats.map((s) => ({
              left: s.label.toUpperCase(),
              right: s.value.toUpperCase(),
            })),
            ...payload.topPrs.slice(0, 3).map((pr) => ({
              left: clip(pr.exerciseName.toUpperCase(), 22),
              right: options.showWeights ? clip(pr.detail, 14) : copy.receiptPrTag.toUpperCase(),
            })),
          ];

    const listStartY = receiptY + 260;
    const rowGap = isStory ? 66 : 52;
    const summaryY = Math.min(botY - 220, listStartY + rows.length * rowGap + 44);

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="${width}" height="${height}" fill="${palette.bg}" />
      <path d="${paperPath}" fill="${paper}" />
      <text x="${width / 2}" y="${receiptY + 86}" text-anchor="middle" fill="${ink}" font-family="${MONO}" font-size="44" font-weight="800" letter-spacing="4">${esc(copy.brand.toUpperCase())}</text>
      <text x="${width / 2}" y="${receiptY + 132}" text-anchor="middle" fill="${dim}" font-family="${MONO}" font-size="24" font-weight="600">${esc(copy.receiptTitle.toUpperCase())} · ${esc(copy.dateLabel.toUpperCase())}</text>
      <line x1="${receiptX + 48}" y1="${receiptY + 162}" x2="${receiptX + receiptW - 48}" y2="${receiptY + 162}" stroke="${dim}" stroke-width="2" stroke-dasharray="8 8" />
      <text x="${receiptX + 48}" y="${receiptY + 212}" fill="${ink}" font-family="${MONO}" font-size="30" font-weight="800">${esc(clip(title.toUpperCase(), 28))}</text>
      ${rows
        .map(
          (row, i) => `<g>
            <text x="${receiptX + 48}" y="${listStartY + i * rowGap}" fill="${ink}" font-family="${MONO}" font-size="26" font-weight="600">${esc(row.left)}</text>
            <text x="${receiptX + receiptW - 48}" y="${listStartY + i * rowGap}" text-anchor="end" fill="${dim}" font-family="${MONO}" font-size="26" font-weight="700">${esc(row.right)}</text>
          </g>`,
        )
        .join("")}
      <line x1="${receiptX + 48}" y1="${summaryY - 26}" x2="${receiptX + receiptW - 48}" y2="${summaryY - 26}" stroke="${dim}" stroke-width="2" stroke-dasharray="8 8" />
      <text x="${receiptX + 48}" y="${summaryY + 20}" fill="${ink}" font-family="${MONO}" font-size="26" font-weight="800">${esc(copy.receiptCostLabel.toUpperCase())}</text>
      <text x="${receiptX + receiptW - 48}" y="${summaryY + 20}" text-anchor="end" fill="${ink}" font-family="${MONO}" font-size="26" font-weight="800">${esc(copy.receiptCostValue.toUpperCase())}</text>
      <text x="${receiptX + 48}" y="${summaryY + 66}" fill="${dim}" font-family="${MONO}" font-size="24" font-weight="600">${esc(copy.receiptBalanceLabel.toUpperCase())}</text>
      <text x="${receiptX + receiptW - 48}" y="${summaryY + 66}" text-anchor="end" fill="${dim}" font-family="${MONO}" font-size="24" font-weight="600">${esc(copy.receiptBalanceValue.toUpperCase())}</text>
      ${
        options.showCoach && copy.coachedBy
          ? `<text x="${width / 2}" y="${botY - 64}" text-anchor="middle" fill="${dim}" font-family="${MONO}" font-size="22" font-weight="600">${esc(clip(copy.coachedBy.toUpperCase(), 38))}</text>`
          : `<text x="${width / 2}" y="${botY - 64}" text-anchor="middle" fill="${dim}" font-family="${MONO}" font-size="22" font-weight="600">${esc(clip(copy.receiptThanks.toUpperCase(), 38))}</text>`
      }
    </svg>`;
  }

  // 3. ARCADE / QUEST RPG THEME (Gamification & Fun!)
  if (options.template === "rpg") {
    const quest = questStats(payload);
    const barW = innerW - 96;
    const fillW = Math.max(24, Math.round(barW * quest.progress));
    const cardTop = isStory ? 220 : 120;
    const cardH = isStory ? 1140 : height - 290;
    const badgeY = cardTop + (isStory ? 680 : 510);
    const shownBadges = copy.badges.slice(0, 3);
    const badgeCount = Math.max(1, shownBadges.length);
    const badgeWidth = (barW - 16 * (badgeCount - 1)) / badgeCount;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${palette.bg}" />
          <stop offset="100%" stop-color="${palette.bgGlow}" />
        </linearGradient>
        <linearGradient id="xp" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${palette.primary}" />
          <stop offset="100%" stop-color="${palette.accent}" />
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#bg)" />
      <rect x="${pad}" y="${cardTop}" width="${innerW}" height="${cardH}" rx="48" fill="${palette.surface}" stroke="${palette.accent}" stroke-width="3" />
      <rect x="${pad + 48}" y="${cardTop + 48}" width="310" height="54" rx="27" fill="${palette.primarySoft}" />
      <text x="${pad + 203}" y="${cardTop + 84}" text-anchor="middle" fill="${palette.primary}" font-family="${FONT}" font-size="24" font-weight="800" letter-spacing="1.5">${esc(copy.questComplete.toUpperCase())}</text>
      <text x="${width - pad - 48}" y="${cardTop + 86}" text-anchor="end" fill="${palette.pr}" font-family="${FONT}" font-size="30" font-weight="800">${esc(copy.levelLabel)}</text>
      <text x="${pad + 48}" y="${cardTop + 184}" fill="${palette.fg}" font-family="${FONT}" font-size="56" font-weight="800">${esc(clip(title, 24))}</text>
      <text x="${pad + 48}" y="${cardTop + 236}" fill="${palette.accent}" font-family="${FONT}" font-size="32" font-weight="700">${esc(copy.rankLabel)} · ${esc(copy.xpLabel)}</text>

      <rect x="${pad + 48}" y="${cardTop + 276}" width="${barW}" height="28" rx="14" fill="${palette.surfaceRaised}" />
      <rect x="${pad + 48}" y="${cardTop + 276}" width="${fillW}" height="28" rx="14" fill="url(#xp)" />

      ${renderMuscleGroup(payload.primaryMuscles, payload.secondaryMuscles, palette, pad + 48, cardTop + 324, barW, isStory ? 310 : 165)}

      ${shownBadges
        .map((badge, i) => {
          const bx = pad + 48 + i * (badgeWidth + 16);
          return `<g>
            <rect x="${bx}" y="${badgeY}" width="${badgeWidth}" height="64" rx="32" fill="${palette.surfaceRaised}" stroke="${palette.border}" stroke-width="2" />
            <text x="${bx + badgeWidth / 2}" y="${badgeY + 40}" text-anchor="middle" fill="${palette.fg}" font-family="${FONT}" font-size="22" font-weight="700">★ ${esc(clip(badge, 18))}</text>
          </g>`;
        })
        .join("")}

      ${statPills(coreStats, palette, pad + 48, cardTop + cardH - 196, barW, 148)}
      ${brandFooter(palette, copy, options.showCoach, width, footerY)}
    </svg>`;
  }

  // 4. FUN REAL-WORLD WEIGHT COMPARISON THEME
  if (options.template === "funWeight") {
    const comp =
      payload.kind === "workout" && options.showWeights ? volumeComparison(payload.volumeKg) : null;
    const headline = comp ? copy.funHeadline : copy.funFallbackHeadline;
    const subline = comp ? copy.funSubline : copy.funFallbackSubline;
    const centerY = isStory ? 760 : height * 0.45;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <radialGradient id="glow" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stop-color="${palette.bgGlow}" />
          <stop offset="100%" stop-color="${palette.bg}" />
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#glow)" />
      <text x="${pad}" y="${isStory ? 180 : 124}" fill="${palette.primary}" font-family="${FONT}" font-size="28" font-weight="800" letter-spacing="1.5">${esc(copy.funEyebrow.toUpperCase())}</text>
      <text x="${width - pad}" y="${isStory ? 180 : 124}" text-anchor="end" fill="${palette.muted}" font-family="${FONT}" font-size="26" font-weight="600">${esc(copy.dateLabel)}</text>

      <circle cx="${width / 2}" cy="${centerY - 120}" r="110" fill="${palette.surface}" stroke="${palette.primary}" stroke-width="4" />
      ${renderFunEmblem(comp?.key ?? null, palette.primary, width / 2, centerY - 120)}

      <text x="${width / 2}" y="${centerY + 72}" text-anchor="middle" fill="${palette.fg}" font-family="${FONT}" font-size="60" font-weight="800">${esc(clip(headline, 26))}</text>
      <text x="${width / 2}" y="${centerY + 132}" text-anchor="middle" fill="${palette.muted}" font-family="${FONT}" font-size="30" font-weight="600">${esc(clip(subline, 44))}</text>

      ${statPills(coreStats, palette, pad, height - (isStory ? 390 : 300), innerW, 152)}
      ${brandFooter(palette, copy, options.showCoach, width, footerY)}
    </svg>`;
  }

  // 5. STREAK & CONSISTENCY MILESTONE THEME
  if (options.template === "streak") {
    const weeks =
      payload.kind === "progress"
        ? payload.weeks.slice(-12)
        : Array.from({ length: 12 }, (_, i) => ({
            completed: i >= 12 - Math.min(12, Math.max(1, payload.streakWeeks ?? 1)) ? 1 : 0,
            target: 1,
          }));
    const bigValue =
      payload.kind === "progress"
        ? copy.streakValue
        : payload.streakWeeks && payload.streakWeeks > 0
          ? copy.streakValue
          : copy.setsShortValue;
    const bigLabel =
      payload.kind === "progress"
        ? copy.consistencyHeading
        : payload.streakWeeks && payload.streakWeeks > 0
          ? copy.streakLabel
          : copy.workoutComplete;

    const dotGap = 18;
    const dotSize = Math.floor((innerW - dotGap * 11) / 12);
    const gridY = isStory ? 840 : height * 0.5;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="${palette.bgGlow}" />
          <stop offset="100%" stop-color="${palette.bg}" />
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#bg)" />
      <text x="${pad}" y="${isStory ? 180 : 124}" fill="${palette.success}" font-family="${FONT}" font-size="28" font-weight="800" letter-spacing="1.5">${esc(bigLabel.toUpperCase())}</text>
      <text x="${width - pad}" y="${isStory ? 180 : 124}" text-anchor="end" fill="${palette.muted}" font-family="${FONT}" font-size="26" font-weight="600">${esc(copy.dateLabel)}</text>

      <text x="${pad}" y="${isStory ? 440 : 300}" fill="${palette.fg}" font-family="${FONT}" font-size="112" font-weight="800" letter-spacing="-2">${esc(clip(bigValue, 16))}</text>
      <text x="${pad}" y="${isStory ? 512 : 364}" fill="${palette.muted}" font-family="${FONT}" font-size="36" font-weight="600">${esc(clip(title, 34))}</text>

      <rect x="${pad}" y="${gridY - 40}" width="${innerW}" height="${dotSize + 80}" rx="32" fill="${palette.surface}" stroke="${palette.border}" stroke-width="2" />
      ${weeks
        .map((w, i) => {
          const hit = w.target !== null ? w.completed >= w.target : w.completed > 0;
          const fill = hit
            ? palette.success
            : w.completed > 0
              ? palette.primary
              : palette.surfaceRaised;
          const dx = pad + 24 + i * (dotSize + (innerW - 48 - dotSize * 12) / 11);
          return `<rect x="${dx.toFixed(1)}" y="${gridY}" width="${dotSize}" height="${dotSize}" rx="16" fill="${fill}" />`;
        })
        .join("")}

      ${statPills(coreStats, palette, pad, height - (isStory ? 390 : 300), innerW, 152)}
      ${brandFooter(palette, copy, options.showCoach, width, footerY)}
    </svg>`;
  }

  // 6. DEFAULT: SIGNATURE MUSCLE MAP CARD
  const prs = payload.kind === "workout" ? payload.prs : payload.topPrs;
  const mapTop = isStory ? 340 : 240;
  const mapH = isStory ? (prs.length > 0 ? 880 : 960) : height - (prs.length > 0 ? 640 : 560);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <radialGradient id="bg" cx="50%" cy="38%" r="68%">
        <stop offset="0%" stop-color="${palette.bgGlow}" />
        <stop offset="100%" stop-color="${palette.bg}" />
      </radialGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#bg)" />
    <text x="${pad}" y="${isStory ? 168 : 118}" fill="${palette.primary}" font-family="${FONT}" font-size="28" font-weight="800" letter-spacing="1.5">${esc(copy.musclesWorked.toUpperCase())}</text>
    <text x="${width - pad}" y="${isStory ? 168 : 118}" text-anchor="end" fill="${palette.muted}" font-family="${FONT}" font-size="26" font-weight="600">${esc(copy.dateLabel)}</text>
    <text x="${pad}" y="${isStory ? 250 : 196}" fill="${palette.fg}" font-family="${FONT}" font-size="60" font-weight="800" letter-spacing="-1">${esc(clip(title, 26))}</text>

    ${renderMuscleGroup(payload.primaryMuscles, payload.secondaryMuscles, palette, pad, mapTop, innerW, mapH)}

    ${
      prs.length > 0
        ? `<g>
            <rect x="${pad}" y="${height - (isStory ? 470 : 370)}" width="${innerW}" height="64" rx="32" fill="${palette.surface}" stroke="${palette.pr}" stroke-width="2" />
            <text x="${width / 2}" y="${height - (isStory ? 428 : 328)}" text-anchor="middle" fill="${palette.pr}" font-family="${FONT}" font-size="26" font-weight="700">★ ${esc(clip(options.showWeights ? `${prs[0]!.exerciseName} — ${prs[0]!.detail}` : `${copy.prsSummary} (${prs[0]!.exerciseName})`, 46))}</text>
          </g>`
        : ""
    }

    ${statPills(coreStats, palette, pad, height - (isStory ? 380 : 292), innerW, 148)}
    ${brandFooter(palette, copy, options.showCoach, width, footerY)}
  </svg>`;
}
