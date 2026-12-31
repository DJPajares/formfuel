"use client";

import {
  formatShareText,
  type QuestBadgeKey,
  type QuestRankKey,
  questStats,
  renderShareCardSvg,
  SHARE_FORMAT_DIMENSIONS,
  SHARE_FORMATS,
  SHARE_TEMPLATES,
  type ShareFormat,
  type ShareOptions,
  type SharePayload,
  type ShareSvgCopy,
  type ShareTemplate,
  type ShareTextLabels,
  type ShareTone,
  type VolumeThingKey,
  volumeComparison,
} from "@formfuel/shared";
import {
  Check,
  Copy,
  Download,
  Flame,
  Gamepad2,
  Receipt,
  Scale,
  Share2,
  Sparkles,
  Sticker,
} from "lucide-react";
import Image from "next/image";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { Button } from "@/components/ui/button";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatVolume } from "@/lib/format";
import { cn } from "@/lib/utils";

const TEMPLATE_ICONS: Record<ShareTemplate, typeof Sparkles> = {
  muscle: Sparkles,
  sticker: Sticker,
  receipt: Receipt,
  funWeight: Scale,
  rpg: Gamepad2,
  streak: Flame,
};

const TEMPLATE_LABEL_KEYS: Record<
  ShareTemplate,
  | "templateMuscle"
  | "templateSticker"
  | "templateReceipt"
  | "templateFunWeight"
  | "templateRpg"
  | "templateStreak"
> = {
  muscle: "templateMuscle",
  sticker: "templateSticker",
  receipt: "templateReceipt",
  funWeight: "templateFunWeight",
  rpg: "templateRpg",
  streak: "templateStreak",
};

const FORMAT_LABEL_KEYS: Record<
  ShareFormat,
  {
    label: "formatStory" | "formatPost" | "formatSquare" | "formatSticker" | "formatText";
    hint:
      | "formatStoryHint"
      | "formatPostHint"
      | "formatSquareHint"
      | "formatStickerHint"
      | "formatTextHint";
  }
> = {
  story: { label: "formatStory", hint: "formatStoryHint" },
  post: { label: "formatPost", hint: "formatPostHint" },
  square: { label: "formatSquare", hint: "formatSquareHint" },
  sticker: { label: "formatSticker", hint: "formatStickerHint" },
  text: { label: "formatText", hint: "formatTextHint" },
};

const RANK_KEYS: Record<
  QuestRankKey,
  | "rankFreshStart"
  | "rankIronRegular"
  | "rankMomentumBuilder"
  | "rankPrHunter"
  | "rankConsistencyChamp"
  | "rankUnstoppable"
> = {
  freshStart: "rankFreshStart",
  ironRegular: "rankIronRegular",
  momentumBuilder: "rankMomentumBuilder",
  prHunter: "rankPrHunter",
  consistencyChamp: "rankConsistencyChamp",
  unstoppable: "rankUnstoppable",
};

const BADGE_KEYS: Record<
  QuestBadgeKey,
  | "badgeShowedUp"
  | "badgePrUnlocked"
  | "badgeOnAStreak"
  | "badgeMilestoneHit"
  | "badgeHeavySession"
  | "badgeCoached"
> = {
  showedUp: "badgeShowedUp",
  prUnlocked: "badgePrUnlocked",
  onAStreak: "badgeOnAStreak",
  milestoneHit: "badgeMilestoneHit",
  heavySession: "badgeHeavySession",
  coached: "badgeCoached",
};

const FUN_THING_KEYS: Record<
  VolumeThingKey,
  | "funThingGoldenRetriever"
  | "funThingGrandPiano"
  | "funThingCompactCar"
  | "funThingElephant"
  | "funThingCityBus"
  | "funThingBlueWhale"
> = {
  goldenRetriever: "funThingGoldenRetriever",
  grandPiano: "funThingGrandPiano",
  compactCar: "funThingCompactCar",
  elephant: "funThingElephant",
  cityBus: "funThingCityBus",
  blueWhale: "funThingBlueWhale",
};

async function svgToPngBlob(svg: string, width: number, height: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new globalThis.Image();
      image.decoding = "sync";
      image.addEventListener("load", () => resolve(image), { once: true });
      image.addEventListener("error", () => reject(new Error("svg_decode_failed")), { once: true });
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas_unavailable");
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("png_encode_failed");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function defaultTemplateFor(payload: SharePayload): ShareTemplate {
  return payload.kind === "progress" ? "streak" : "muscle";
}

function defaultFormatFor(payload: SharePayload): ShareFormat {
  return payload.kind === "progress" ? "post" : "story";
}

/**
 * Interactive social-media share studio for finished workouts and training progress.
 * All rendering and PNG export happens locally in the browser; readiness, soreness, pain flags,
 * notes, and calories are never accepted or displayed.
 */
export function ShareStudioSheet({
  open,
  onOpenChange,
  payload,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payload: SharePayload;
}) {
  const t = useTranslations("ShareStudio");
  const format = useFormatter();
  const now = useNow();

  const [template, setTemplate] = useState<ShareTemplate>(() => defaultTemplateFor(payload));
  const [shareFormat, setShareFormat] = useState<ShareFormat>(() => defaultFormatFor(payload));
  const [tone, setTone] = useState<ShareTone>("dark");
  const [showWeights, setShowWeights] = useState(true);
  const [showExercises, setShowExercises] = useState(true);
  const [showCoach, setShowCoach] = useState(Boolean(payload.coachName));
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);

  function handleOpenChange(next: boolean) {
    if (!next) {
      setError(false);
      setCopied(false);
    }
    onOpenChange(next);
  }

  const options: ShareOptions = useMemo(
    () => ({
      template,
      format: shareFormat,
      tone,
      showWeights,
      showExercises,
      showCoach: showCoach && Boolean(payload.coachName),
    }),
    [template, shareFormat, tone, showWeights, showExercises, showCoach, payload.coachName],
  );

  const { copy, textLabels } = useMemo<{ copy: ShareSvgCopy; textLabels: ShareTextLabels }>(() => {
    const quest = questStats(payload);
    const isWorkout = payload.kind === "workout";
    const durationMin = isWorkout ? payload.durationMinutes : null;
    const durationValue =
      durationMin === null
        ? ""
        : durationMin < 60
          ? t("durationMinutes", { minutes: durationMin })
          : t("durationHours", {
              hours: Math.floor(durationMin / 60),
              minutes: durationMin % 60,
            });
    const volumeKg = isWorkout ? payload.volumeKg : 0;
    const volumeValue = formatVolume(format, volumeKg, payload.unit);
    const fun = isWorkout ? volumeComparison(volumeKg) : null;
    const funThing = fun ? t(FUN_THING_KEYS[fun.key], { count: fun.count }) : null;
    const dateLabel = isWorkout
      ? format.dateTime(new Date(`${payload.localDate}T00:00:00Z`), {
          dateStyle: "medium",
          timeZone: "UTC",
        })
      : format.dateTime(now, { dateStyle: "medium" });
    const streakCount = isWorkout ? (payload.streakWeeks ?? 0) : payload.currentStreak;
    const bestStreakCount = isWorkout ? (payload.streakWeeks ?? 0) : payload.bestStreak;
    const prsCount = isWorkout ? payload.prs.length : payload.topPrs.length;

    const svgCopy: ShareSvgCopy = {
      brand: t("brand"),
      tagline: t("tagline"),
      progressTitle: t("progressTitle"),
      workoutComplete: t("workoutComplete"),
      questComplete: t("questComplete"),
      receiptTitle: t("receiptTitle"),
      receiptCostLabel: t("receiptCostLabel"),
      receiptCostValue: t("receiptCostValue"),
      receiptBalanceLabel: t("receiptBalanceLabel"),
      receiptBalanceValue: t("receiptBalanceValue"),
      receiptThanks: t("receiptThanks"),
      receiptPrTag: t("receiptPrTag"),
      durationLabel: t("durationLabel"),
      durationValue,
      setsLabel: t("setsLabel"),
      setsValue: isWorkout ? format.number(payload.setsCompleted) : "0",
      setsShortValue: isWorkout ? t("setsShort", { count: payload.setsCompleted }) : "",
      formatSetsCount: (count) => t("setsShort", { count }),
      volumeLabel: t("volumeLabel"),
      volumeValue,
      prsLabel: t("prsLabel"),
      prsValue: format.number(prsCount),
      prsSummary: t("prsCount", { count: prsCount }),
      workoutsLabel: t("workoutsLabel"),
      workoutsValue: isWorkout ? "1" : format.number(payload.totalWorkouts),
      streakLabel: t("streakLabel"),
      streakValue: t("streakShort", { count: streakCount }),
      bestStreakLabel: t("bestStreakLabel"),
      bestStreakValue: t("streakShort", { count: bestStreakCount }),
      levelLabel: t("levelLabel", { level: quest.level }),
      xpLabel: t("xpLabel", { xp: format.number(quest.xp) }),
      rankLabel: t(RANK_KEYS[quest.rank]),
      badges: quest.badges.map((b) => t(BADGE_KEYS[b])),
      funEyebrow: t("funEyebrow"),
      funHeadline: funThing ?? "",
      funSubline: durationValue
        ? t("funSubline", { volume: volumeValue, duration: durationValue })
        : t("funSublineNoDuration", { volume: volumeValue }),
      funFallbackHeadline: isWorkout
        ? t("funFallbackHeadline", { sets: payload.setsCompleted })
        : t("funFallbackProgressHeadline", { count: payload.totalWorkouts }),
      funFallbackSubline:
        isWorkout && durationValue
          ? t("funFallbackSubline", { duration: durationValue })
          : t("funFallbackProgressSubline"),
      coachedBy: payload.coachName ? t("coachedBy", { name: payload.coachName }) : undefined,
      dateLabel,
      musclesWorked: t("musclesWorked"),
      consistencyHeading: t("consistencyHeading"),
      topPrsHeading: t("topPrsHeading"),
    };

    const labels: ShareTextLabels = {
      brand: t("brand"),
      duration: durationValue,
      sets: isWorkout ? t("setsShort", { count: payload.setsCompleted }) : "",
      volume: volumeKg > 0 ? volumeValue : undefined,
      funComparison: funThing ? t("funTextLine", { thing: funThing }) : undefined,
      prsHeader: prsCount > 0 ? t("prsCount", { count: prsCount }) : undefined,
      streakLine: streakCount > 0 ? t("streakLong", { count: streakCount }) : undefined,
      workoutsTotal: isWorkout ? undefined : t("workoutsTotal", { count: payload.totalWorkouts }),
      coachedBy: payload.coachName ? t("coachedBy", { name: payload.coachName }) : undefined,
      questLine: t("questLine", { xp: format.number(quest.xp), level: quest.level }),
      progressTitle: t("progressTitle"),
      moreExercises: (count) => t("moreExercises", { count }),
    };

    return { copy: svgCopy, textLabels: labels };
  }, [payload, format, now, t]);

  const isTextFormat = shareFormat === "text";
  const effectiveFormat: ShareFormat =
    !isTextFormat && template === "sticker" ? "sticker" : shareFormat;
  const isTransparent = effectiveFormat === "sticker";

  const svg = useMemo(
    () => (!open || isTextFormat ? null : renderShareCardSvg(payload, options, copy)),
    [open, isTextFormat, payload, options, copy],
  );
  const svgPreviewSrc = useMemo(
    () => (svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null),
    [svg],
  );
  const shareText = useMemo(
    () => (open ? formatShareText(payload, options, textLabels) : ""),
    [open, payload, options, textLabels],
  );

  const dims = effectiveFormat === "text" ? null : SHARE_FORMAT_DIMENSIONS[effectiveFormat];

  function selectTemplate(next: ShareTemplate) {
    setTemplate(next);
    if (next === "sticker") {
      setShareFormat("sticker");
    } else if (shareFormat === "sticker") {
      setShareFormat(defaultFormatFor(payload));
    }
  }

  function selectFormat(next: ShareFormat) {
    setShareFormat(next);
    if (next === "sticker") {
      setTemplate("sticker");
    } else if (next !== "text" && template === "sticker") {
      setTemplate(defaultTemplateFor(payload));
    }
  }

  async function buildPngFile(): Promise<File | null> {
    if (!svg || !dims) return null;
    const blob = await svgToPngBlob(svg, dims.width, dims.height);
    const filename = `formfuel-${template}-${shareFormat}.png`;
    return new File([blob], filename, { type: "image/png" });
  }

  async function handleDownloadPng() {
    if (!svg || !dims) return;
    setBusy(true);
    setError(false);
    try {
      const file = await buildPngFile();
      if (!file) return;
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function handleShareImage() {
    if (!svg || !dims) return;
    setBusy(true);
    setError(false);
    try {
      const file = await buildPngFile();
      if (!file) return;
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        navigator.canShare?.({ files: [file] })
      ) {
        try {
          await navigator.share({
            files: [file],
            title: payload.kind === "workout" ? payload.title : t("progressTitle"),
          });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
        }
      }
      // Graceful fallback when native Web Share with files isn't supported (e.g. desktop browsers).
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyText() {
    setError(false);
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(true);
    }
  }

  async function handleShareText() {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ text: shareText });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    await handleCopyText();
  }

  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="bottom"
        desktop="modal"
        scrollable
        closeLabel={t("close")}
        className="max-h-[92dvh] md:max-w-2xl"
      >
        <SheetHeader className="pr-12 pb-0">
          <SheetTitle>
            {payload.kind === "workout" ? t("title") : t("progressSheetTitle")}
          </SheetTitle>
          <SheetDescription>{t("description")}</SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-5 px-4 pb-4">
          {/* Live preview */}
          <div className="flex flex-col items-center gap-2">
            {isTextFormat ? (
              <pre className="bg-surface text-foreground w-full overflow-x-auto rounded-2xl border p-4 font-sans text-sm leading-relaxed whitespace-pre-wrap">
                {shareText}
              </pre>
            ) : (
              <div
                className={cn(
                  "flex w-full items-center justify-center overflow-hidden rounded-2xl border p-3",
                  isTransparent
                    ? "bg-[repeating-conic-gradient(var(--muted)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]"
                    : "bg-surface",
                )}
              >
                {svgPreviewSrc && dims && (
                  <Image
                    src={svgPreviewSrc}
                    alt={payload.kind === "workout" ? payload.title : t("progressTitle")}
                    width={dims.width}
                    height={dims.height}
                    unoptimized
                    className="max-h-[340px] w-auto rounded-xl object-contain shadow-md md:max-h-[380px]"
                  />
                )}
              </div>
            )}
            {isTransparent && !isTextFormat && (
              <p className="text-muted-foreground text-center text-xs">{t("transparentHint")}</p>
            )}
          </div>

          {/* Theme picker */}
          {!isTextFormat && (
            <div className="flex flex-col gap-2">
              <span className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                {t("themeLabel")}
              </span>
              <ScrollShadow orientation="horizontal" className="-mx-1 px-1 py-1">
                <div className="flex gap-2">
                  {SHARE_TEMPLATES.map((key) => {
                    const Icon = TEMPLATE_ICONS[key];
                    const active = template === key;
                    return (
                      <Button
                        key={key}
                        type="button"
                        variant={active ? "default" : "secondary"}
                        aria-pressed={active}
                        onClick={() => selectTemplate(key)}
                        className="h-11 shrink-0 gap-2 rounded-full px-4 text-sm font-semibold"
                      >
                        <Icon className="size-4" aria-hidden="true" />
                        {t(TEMPLATE_LABEL_KEYS[key])}
                      </Button>
                    );
                  })}
                </div>
              </ScrollShadow>
            </div>
          )}

          {/* Format & platform picker */}
          <div className="flex flex-col gap-2">
            <span className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
              {t("formatLabel")}
            </span>
            <ScrollShadow orientation="horizontal" className="-mx-1 px-1 py-1">
              <div className="flex gap-2">
                {SHARE_FORMATS.map((fmt) => {
                  const active = shareFormat === fmt;
                  const meta = FORMAT_LABEL_KEYS[fmt];
                  return (
                    <Button
                      key={fmt}
                      type="button"
                      variant="ghost"
                      aria-pressed={active}
                      onClick={() => selectFormat(fmt)}
                      className={cn(
                        "flex h-auto min-h-12 shrink-0 flex-col items-start gap-0.5 rounded-xl border px-3.5 py-2 text-left",
                        active
                          ? "border-primary bg-primary/15 text-foreground hover:bg-primary/20"
                          : "bg-surface text-foreground hover:bg-surface-raised",
                      )}
                    >
                      <span className="text-sm font-semibold">{t(meta.label)}</span>
                      <span className="text-muted-foreground text-xs font-normal">
                        {t(meta.hint)}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </ScrollShadow>
          </div>

          {/* Privacy & tone options */}
          <div className="flex flex-col gap-2">
            <span className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
              {t("optionsLabel")}
            </span>
            <div className="flex flex-wrap gap-2">
              {!isTextFormat && template !== "receipt" && (
                <fieldset className="bg-surface inline-flex rounded-full border p-0.5">
                  <legend className="sr-only">{t("toneLabel")}</legend>
                  {(["dark", "light"] as const).map((value) => (
                    <Button
                      key={value}
                      type="button"
                      variant={tone === value ? "default" : "ghost"}
                      aria-pressed={tone === value}
                      onClick={() => setTone(value)}
                      className="h-10 rounded-full px-3.5 text-sm font-semibold"
                    >
                      {t(value === "dark" ? "toneDark" : "toneLight")}
                    </Button>
                  ))}
                </fieldset>
              )}

              <ToggleChip
                pressed={showWeights}
                onToggle={() => setShowWeights((v) => !v)}
                label={t("showWeights")}
              />
              {payload.kind === "workout" && payload.exercises.length > 0 && (
                <ToggleChip
                  pressed={showExercises}
                  onToggle={() => setShowExercises((v) => !v)}
                  label={t("showExercises")}
                />
              )}
              {payload.coachName && (
                <ToggleChip
                  pressed={showCoach}
                  onToggle={() => setShowCoach((v) => !v)}
                  label={t("showCoach")}
                />
              )}
            </div>
          </div>

          {error && <ErrorNotice>{t("shareFailed")}</ErrorNotice>}

          {/* Export actions */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {isTextFormat ? (
              <>
                <Button
                  type="button"
                  className="h-12 flex-1 gap-2 rounded-full text-base font-semibold"
                  onClick={() => void handleCopyText()}
                >
                  {copied ? (
                    <Check className="size-4" aria-hidden="true" />
                  ) : (
                    <Copy className="size-4" aria-hidden="true" />
                  )}
                  {copied ? t("copiedText") : t("copyText")}
                </Button>
                {canNativeShare && (
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-12 gap-2 rounded-full px-5 text-base font-semibold"
                    onClick={() => void handleShareText()}
                  >
                    <Share2 className="size-4" aria-hidden="true" />
                    {t("shareText")}
                  </Button>
                )}
              </>
            ) : (
              <>
                {canNativeShare ? (
                  <>
                    <Button
                      type="button"
                      disabled={busy}
                      className="h-12 flex-1 gap-2 rounded-full text-base font-semibold"
                      onClick={() => void handleShareImage()}
                    >
                      <Share2 className="size-4" aria-hidden="true" />
                      {busy ? t("preparing") : t("shareImage")}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      className="h-12 gap-2 rounded-full px-5 text-base font-semibold"
                      onClick={() => void handleDownloadPng()}
                    >
                      <Download className="size-4" aria-hidden="true" />
                      {t("downloadPng")}
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    disabled={busy}
                    className="h-12 flex-1 gap-2 rounded-full text-base font-semibold"
                    onClick={() => void handleDownloadPng()}
                  >
                    <Download className="size-4" aria-hidden="true" />
                    {busy ? t("preparing") : t("downloadPng")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  className="h-12 gap-2 rounded-full px-5 text-base font-semibold"
                  onClick={() => void handleCopyText()}
                >
                  {copied ? (
                    <Check className="size-4" aria-hidden="true" />
                  ) : (
                    <Copy className="size-4" aria-hidden="true" />
                  )}
                  {copied ? t("copiedText") : t("copyText")}
                </Button>
              </>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ToggleChip({
  pressed,
  onToggle,
  label,
}: {
  pressed: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-pressed={pressed}
      onClick={onToggle}
      className={cn(
        "inline-flex h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold",
        pressed
          ? "border-primary bg-primary/15 text-foreground hover:bg-primary/20"
          : "bg-surface text-muted-foreground hover:text-foreground",
      )}
    >
      {pressed && <Check className="text-primary size-3.5" aria-hidden="true" />}
      {label}
    </Button>
  );
}
