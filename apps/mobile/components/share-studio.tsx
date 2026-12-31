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
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import Check from "lucide-react-native/icons/check";
import MessageSquare from "lucide-react-native/icons/message-square";
import Share2 from "lucide-react-native/icons/share-2";
import { useMemo, useRef, useState } from "react";
import { ScrollView, Share, View } from "react-native";
import type Svg from "react-native-svg";
import { SvgXml } from "react-native-svg";
import { useFormatter, useNow, useTranslations } from "use-intl";
import { calendarDate } from "../lib/dates";
import { Button } from "./button";
import { ChipRow } from "./chip-row";
import { useColors } from "./colors";
import { FieldError } from "./field";
import { useWords } from "./live/words";
import { Press } from "./press";
import { ScrollShadow, useScrollShadow } from "./scroll-shadow";
import { Sheet, SheetBody, SheetFooter } from "./sheet";
import { Text } from "./text";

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

function defaultTemplateFor(payload: SharePayload): ShareTemplate {
  return payload.kind === "progress" ? "streak" : "muscle";
}

function defaultFormatFor(payload: SharePayload): ShareFormat {
  return payload.kind === "progress" ? "post" : "story";
}

/**
 * Interactive social-media share studio for native mobile.
 * Renders all 6 themes and 5 formats locally with react-native-svg and shares PNGs via expo-sharing
 * (with graceful fallback to native text sharing). Never accepts or displays readiness, soreness,
 * pain flags, notes, or nutrition logs (PRD §20.3).
 */
export function ShareStudioSheet({
  payload,
  onClose,
}: {
  payload: SharePayload;
  onClose: () => void;
}) {
  const t = useTranslations("ShareStudio");
  const format = useFormatter();
  const now = useNow();
  const colors = useColors();
  const words = useWords(payload.unit);
  const formatShadow = useScrollShadow("horizontal");
  const svgRef = useRef<Svg | null>(null);

  const [template, setTemplate] = useState<ShareTemplate>(() => defaultTemplateFor(payload));
  const [shareFormat, setShareFormat] = useState<ShareFormat>(() => defaultFormatFor(payload));
  const [tone, setTone] = useState<ShareTone>("dark");
  const [showWeights, setShowWeights] = useState(true);
  const [showExercises, setShowExercises] = useState(true);
  const [showCoach, setShowCoach] = useState(Boolean(payload.coachName));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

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
    const volumeValue = words.volume(volumeKg);
    const fun = isWorkout ? volumeComparison(volumeKg) : null;
    const funThing = fun ? t(FUN_THING_KEYS[fun.key], { count: fun.count }) : null;
    const dateLabel = isWorkout
      ? format.dateTime(calendarDate(payload.localDate), {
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
  }, [payload, format, now, t, words]);

  const isTextFormat = shareFormat === "text";
  const effectiveFormat: ShareFormat =
    !isTextFormat && template === "sticker" ? "sticker" : shareFormat;
  const isTransparent = effectiveFormat === "sticker";

  const svg = useMemo(
    () => (isTextFormat ? null : renderShareCardSvg(payload, options, copy)),
    [isTextFormat, payload, options, copy],
  );
  const shareText = useMemo(
    () => formatShareText(payload, options, textLabels),
    [payload, options, textLabels],
  );

  const dims = effectiveFormat === "text" ? null : SHARE_FORMAT_DIMENSIONS[effectiveFormat];
  const previewMaxH = 260;
  const previewH = dims ? previewMaxH : 0;
  const previewW = dims ? Math.round((dims.width / dims.height) * previewH) : 0;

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

  async function handleShareText() {
    setFailed(false);
    try {
      await Share.share({ message: shareText });
    } catch {
      setFailed(true);
    }
  }

  async function handleShareImage() {
    if (!dims || !svgRef.current) {
      await handleShareText();
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        await Share.share({ message: shareText });
        return;
      }
      const base64 = await new Promise<string>((resolve, reject) => {
        const node = svgRef.current;
        if (!node || typeof node.toDataURL !== "function") {
          reject(new Error("svg_export_unavailable"));
          return;
        }
        node.toDataURL(
          (data: string) => {
            if (data) resolve(data);
            else reject(new Error("empty_png"));
          },
          { width: dims.width, height: dims.height },
        );
      });

      const file = new File(Paths.cache, `formfuel-${template}-${shareFormat}.png`);
      file.write(base64, { encoding: "base64" });
      await Sharing.shareAsync(file.uri, {
        mimeType: "image/png",
        UTI: "public.png",
      });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const templateOptions = useMemo(
    () => SHARE_TEMPLATES.map((key) => ({ value: key, label: t(TEMPLATE_LABEL_KEYS[key]) })),
    [t],
  );

  return (
    <Sheet
      title={payload.kind === "workout" ? t("title") : t("progressSheetTitle")}
      description={t("description")}
      closeLabel={t("close")}
      onClose={onClose}
    >
      <SheetBody>
        {/* Live preview */}
        <View className="items-center gap-2">
          {isTextFormat ? (
            <View className="w-full rounded-2xl border border-border bg-surface p-4">
              <Text className="text-sm leading-6 text-foreground">{shareText}</Text>
            </View>
          ) : (
            <View
              className={`w-full items-center justify-center rounded-2xl border p-3 ${
                isTransparent
                  ? "border-dashed border-muted-foreground/40 bg-background/60"
                  : "border-border bg-surface"
              }`}
            >
              {svg && (
                <View className="overflow-hidden rounded-xl">
                  <SvgXml xml={svg} override={{ width: previewW, height: previewH, ref: svgRef }} />
                </View>
              )}
            </View>
          )}
          {isTransparent && !isTextFormat && (
            <Text className="text-center text-xs text-muted-foreground">
              {t("transparentHint")}
            </Text>
          )}
        </View>

        {/* Card style picker */}
        {!isTextFormat && (
          <View className="gap-1.5">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("themeLabel")}
            </Text>
            <ChipRow
              label={t("themeLabel")}
              options={templateOptions}
              value={template}
              fade="surface-raised"
              onChange={selectTemplate}
            />
          </View>
        )}

        {/* Format & platform picker */}
        <View className="gap-1.5">
          <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("formatLabel")}
          </Text>
          <ScrollShadow
            shadow={formatShadow}
            orientation="horizontal"
            size={24}
            color="surface-raised"
            className="-mx-4 grow-0 md:mx-0"
          >
            <ScrollView
              horizontal
              {...formatShadow.scrollProps}
              accessibilityRole="radiogroup"
              accessibilityLabel={t("formatLabel")}
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="gap-2 px-4 md:px-0"
            >
              {SHARE_FORMATS.map((fmt) => {
                const active = shareFormat === fmt;
                const meta = FORMAT_LABEL_KEYS[fmt];
                return (
                  <Press
                    key={fmt}
                    accessibilityRole="radio"
                    accessibilityLabel={`${t(meta.label)}, ${t(meta.hint)}`}
                    accessibilityState={{ checked: active }}
                    onPress={() => selectFormat(fmt)}
                    className={`min-h-12 justify-center rounded-xl border px-3.5 py-2 active:opacity-80 ${
                      active ? "border-primary bg-primary/15" : "border-border bg-surface"
                    }`}
                  >
                    <Text className="text-sm font-semibold text-foreground">{t(meta.label)}</Text>
                    <Text className="text-xs text-muted-foreground">{t(meta.hint)}</Text>
                  </Press>
                );
              })}
            </ScrollView>
          </ScrollShadow>
        </View>

        {/* Privacy & tone options */}
        <View className="gap-2">
          <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("optionsLabel")}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {!isTextFormat && template !== "receipt" && (
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel={t("toneLabel")}
                className="flex-row rounded-full border border-border bg-surface p-0.5"
              >
                {(["dark", "light"] as const).map((value) => {
                  const active = tone === value;
                  return (
                    <Press
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      onPress={() => setTone(value)}
                      className={`h-10 justify-center rounded-full px-3.5 active:opacity-80 ${
                        active ? "bg-primary" : ""
                      }`}
                    >
                      <Text
                        className={`text-sm font-semibold ${
                          active ? "text-primary-foreground" : "text-muted-foreground"
                        }`}
                      >
                        {t(value === "dark" ? "toneDark" : "toneLight")}
                      </Text>
                    </Press>
                  );
                })}
              </View>
            )}

            <TogglePill
              checked={showWeights}
              label={t("showWeights")}
              onToggle={() => setShowWeights((v) => !v)}
              checkColor={colors.primary}
            />
            {payload.kind === "workout" && payload.exercises.length > 0 && (
              <TogglePill
                checked={showExercises}
                label={t("showExercises")}
                onToggle={() => setShowExercises((v) => !v)}
                checkColor={colors.primary}
              />
            )}
            {payload.coachName && (
              <TogglePill
                checked={showCoach}
                label={t("showCoach")}
                onToggle={() => setShowCoach((v) => !v)}
                checkColor={colors.primary}
              />
            )}
          </View>
        </View>

        {failed && <FieldError>{t("shareFailed")}</FieldError>}
      </SheetBody>

      <SheetFooter>
        {isTextFormat ? (
          <View className="flex-row">
            <Button icon={Share2} label={t("shareText")} onPress={() => void handleShareText()} />
          </View>
        ) : (
          <View className="flex-row gap-2">
            <Button
              icon={Share2}
              disabled={busy}
              label={busy ? t("preparing") : t("shareImage")}
              onPress={() => void handleShareImage()}
            />
            <Button
              fit
              variant="secondary"
              icon={MessageSquare}
              label={t("shareText")}
              onPress={() => void handleShareText()}
            />
          </View>
        )}
      </SheetFooter>
    </Sheet>
  );
}

function TogglePill({
  checked,
  label,
  onToggle,
  checkColor,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  checkColor: string;
}) {
  return (
    <Press
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onToggle}
      className={`h-11 flex-row items-center gap-1.5 rounded-full border px-3.5 active:opacity-80 ${
        checked ? "border-primary bg-primary/15" : "border-border bg-surface"
      }`}
    >
      {checked && <Check size={14} color={checkColor} />}
      <Text
        className={`text-sm font-semibold ${checked ? "text-foreground" : "text-muted-foreground"}`}
      >
        {label}
      </Text>
    </Press>
  );
}
