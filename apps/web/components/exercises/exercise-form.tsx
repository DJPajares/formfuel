"use client";

import {
  EQUIPMENT,
  EXERCISE_CATEGORIES,
  type ExerciseCategory,
  EXERCISE_LIMITS,
  isEquipment,
  isExerciseCategory,
  MUSCLES,
  type Muscle,
  parseExerciseVideo,
  uuidv7,
} from "@formfuel/shared";
import { ArrowLeft, ArrowRight, Check, Plus, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type RefObject, useId, useRef, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import type { LibraryExercise } from "./types";

const LIMITS = EXERCISE_LIMITS;

interface CueDraft {
  key: string;
  text: string;
}

type FieldError = "name" | "primary" | "equipment" | "video";

const CHIP_CLASS =
  "gap-1.5 rounded-full aria-pressed:font-semibold border-border bg-surface text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-primary h-11 px-3.5 text-sm lg:h-9";

const SECONDARY_CHIP_CLASS =
  "gap-1.5 rounded-full aria-pressed:font-semibold border-border bg-surface text-muted-foreground hover:text-foreground aria-pressed:border-foreground/40 aria-pressed:bg-surface-raised aria-pressed:text-foreground h-11 px-3 text-sm lg:h-9";

/**
 * Guided 2-Step "Exercise Studio" bottom drawer (PRD §7.1):
 * - Step 1 ("The Movement"): live preview strip, Name, Category pills, Equipment pills, Primary
 *   muscles, and collapsible Secondary muscles, with both "Save now" and "Add cues & demo →".
 * - Step 2 ("Cues & Demo"): Coaching cues list + optional Demo video URL.
 * Mount with a `key` per open so each draft starts fresh.
 */
export function ExerciseForm({
  open,
  onOpenChange,
  exercise,
  initialName,
  finalFocus,
  saveLabel,
  findCloseMatch,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The exercise to edit, or null to create one. */
  exercise: LibraryExercise | null;
  /** Prefills the name when creating, for example from the plan builder's add bar. */
  initialName?: string;
  /** Where focus goes when the sheet closes, when the element that opened it may be gone. */
  finalFocus?: RefObject<HTMLElement | null>;
  /** The create button's label, for example "Create and add to Upper A". */
  saveLabel?: string;
  /** An existing exercise close to the typed name, which the coach can use instead. */
  findCloseMatch?: (name: string) => { name: string; onUse: () => void } | null;
  onSaved: (exercise: LibraryExercise) => void;
}) {
  const t = useTranslations("Exercises");
  const tMuscle = useTranslations("Muscles");
  const tEquipment = useTranslations("Equipment");
  const tCategory = useTranslations("ExerciseCategories");
  const format = useFormatter();
  const id = useId();
  const nameRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState(exercise?.name ?? initialName ?? "");
  const [category, setCategory] = useState<ExerciseCategory>(
    exercise && isExerciseCategory(exercise.category) ? exercise.category : "strength",
  );
  const [primary, setPrimary] = useState<string[]>(exercise?.primaryMuscles ?? []);
  const [secondary, setSecondary] = useState<string[]>(exercise?.secondaryMuscles ?? []);
  const [showSecondary, setShowSecondary] = useState((exercise?.secondaryMuscles.length ?? 0) > 0);
  const [equipment, setEquipment] = useState<string>(exercise?.equipment ?? "");
  const [cues, setCues] = useState<CueDraft[]>(() =>
    (exercise?.defaultCues.length ? exercise.defaultCues : [""]).map((text) => ({
      key: uuidv7(),
      text,
    })),
  );
  const [videoUrl, setVideoUrl] = useState(exercise?.videoUrl ?? "");
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<"failed" | "gone" | "invalid" | null>(null);

  const closeMatchFound = findCloseMatch?.(name) ?? null;

  function validateStepOne(): FieldError[] {
    const found: FieldError[] = [];
    if (!name.trim()) found.push("name");
    if (!equipment || !isEquipment(equipment)) found.push("equipment");
    if (primary.length === 0) found.push("primary");
    return found;
  }

  function validateAll(): FieldError[] {
    const found = validateStepOne();
    if (videoUrl.trim() && !parseExerciseVideo(videoUrl)) found.push("video");
    return found;
  }

  function focusFirstError(found: FieldError[]) {
    const firstKey = found[0];
    if (!firstKey) return;
    const node = document.getElementById(`${id}-${firstKey}`);
    (firstKey === "primary" || firstKey === "equipment"
      ? node?.querySelector("button")
      : node
    )?.focus();
  }

  function goToStepTwo() {
    const found = validateStepOne();
    setErrors(found);
    if (found.length > 0) {
      focusFirstError(found);
      return;
    }
    setStep(2);
    // The button that was pressed unmounts with step 1, so move focus to the first cue.
    requestAnimationFrame(() => document.getElementById(`${id}-cue-${cues[0]?.key}`)?.focus());
  }

  function backToStepOne() {
    setStep(1);
    requestAnimationFrame(() => nameRef.current?.focus());
  }

  async function saveExercise() {
    if (saving) return;
    const found = validateAll();
    setErrors(found);
    setSaveError(null);
    if (found.length > 0) {
      const hasStepOneError = found.some(
        (f) => f === "name" || f === "equipment" || f === "primary",
      );
      setStep(hasStepOneError ? 1 : 2);
      requestAnimationFrame(() => focusFirstError(found));
      return;
    }
    const json = {
      name: name.trim(),
      primaryMuscles: primary as Muscle[],
      secondaryMuscles: secondary.filter((m) => !primary.includes(m)) as Muscle[],
      equipment: equipment as (typeof EQUIPMENT)[number],
      category,
      defaultCues: cues.map((cue) => cue.text.trim()).filter(Boolean),
      videoUrl: videoUrl.trim() || null,
    };
    setSaving(true);
    try {
      const res = exercise
        ? await api.exercises[":id"].$put({ param: { id: exercise.id }, json })
        : await api.exercises.$post({ json });
      if (res.status === 404) return setSaveError("gone");
      if (res.status === 422) return setSaveError("invalid");
      if (!res.ok) return setSaveError("failed");
      onSaved((await res.json()) as LibraryExercise);
    } catch {
      setSaveError("failed");
    } finally {
      setSaving(false);
    }
  }

  const has = (field: FieldError) => errors.includes(field);
  const clear = (field: FieldError) => setErrors((prev) => prev.filter((e) => e !== field));
  const errorId = (field: FieldError) => `${id}-${field}-error`;

  const previewEquipment =
    equipment && isEquipment(equipment) ? tEquipment(equipment) : t("livePreviewPickEquipment");
  const previewMuscles =
    primary.length > 0
      ? format.list(primary.map((m) => tMuscle(m as Muscle)))
      : t("livePreviewPickMuscles");

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) onOpenChange(false);
      }}
    >
      <SheetContent
        side="bottom"
        scrollable
        className={FOOD_SHEET_CLASS}
        closeLabel={t("formClose")}
        // Name first on keyboard and pointer; on touch, don't pop the keyboard over the sheet.
        initialFocus={(type) => (type === "touch" ? true : nameRef.current)}
        finalFocus={finalFocus ?? true}
      >
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (step === 1) goToStepTwo();
            else void saveExercise();
          }}
          className="flex flex-col gap-4 px-4 pt-3"
        >
          <SheetHeader className="p-0 pr-12 text-left">
            <div className="flex items-center gap-2">
              <span className="bg-primary/15 text-primary rounded-full px-2.5 py-0.5 text-sm font-semibold">
                {t("stepIndicator", { step })}
              </span>
              <span className="text-muted-foreground text-sm" aria-live="polite">
                {step === 1 ? t("stepOneLabel") : t("stepTwoLabel")}
              </span>
            </div>
            <SheetTitle className="mt-1 text-xl font-bold tracking-tight">
              {exercise ? t("formEditTitle") : t("formCreateTitle")}
            </SheetTitle>
            <SheetDescription className="text-muted-foreground text-base md:text-sm">
              {t("formDescription")}
            </SheetDescription>
          </SheetHeader>

          {/* Live Preview Strip */}
          <div className="bg-surface flex items-center justify-between gap-3 rounded-xl border p-2.5">
            {/* Fills in as muscles are picked */}
            <ExerciseThumb primary={primary} secondary={secondary} className="h-12 w-16" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-semibold md:text-sm">
                {name.trim() || t("livePreviewPlaceholder")}
              </div>
              <div className="text-muted-foreground mt-0.5 truncate text-sm">
                {t("livePreviewMeta", {
                  category: tCategory(category),
                  equipment: previewEquipment,
                  muscles: previewMuscles,
                })}
              </div>
            </div>
            <span className="bg-primary/15 text-foreground shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold">
              {t("yours")}
            </span>
          </div>

          {saveError && (
            <ErrorNotice>
              {saveError === "gone"
                ? t("saveGone")
                : saveError === "invalid"
                  ? t("saveInvalid")
                  : t("saveFailed")}
            </ErrorNotice>
          )}

          {step === 1 ? (
            <div className="flex flex-col gap-5">
              {/* Name */}
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${id}-name`}>{t("nameLabel")}</Label>
                <Input
                  ref={nameRef}
                  id={`${id}-name`}
                  value={name}
                  maxLength={LIMITS.name}
                  autoComplete="off"
                  aria-invalid={has("name") || undefined}
                  aria-describedby={has("name") ? errorId("name") : undefined}
                  onChange={(event) => {
                    setName(event.target.value);
                    clear("name");
                  }}
                  className="bg-surface h-11 rounded-xl text-base"
                />
                {has("name") && (
                  <p id={errorId("name")} role="alert" className="text-danger text-sm">
                    {t("nameRequired")}
                  </p>
                )}
                <div aria-live="polite">
                  {!exercise && closeMatchFound && (
                    <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 text-sm">
                      {t("closeMatch")}
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto min-h-11 p-0 text-sm font-semibold lg:min-h-0"
                        onClick={closeMatchFound.onUse}
                      >
                        {t("closeMatchUse", { name: closeMatchFound.name })}
                      </Button>
                    </p>
                  )}
                </div>
              </div>

              {/* Category pill chips */}
              <fieldset className="flex flex-col gap-2 border-0 p-0">
                <legend className="mb-1 text-sm font-medium">{t("categoryLabel")}</legend>
                <ToggleGroup
                  id={`${id}-category`}
                  value={[category]}
                  onValueChange={(value) => {
                    const next = value[0];
                    if (next && isExerciseCategory(next)) setCategory(next);
                  }}
                  className="flex w-full flex-wrap gap-2"
                >
                  {EXERCISE_CATEGORIES.map((item) => (
                    <ToggleGroupItem
                      key={item}
                      value={item}
                      variant="outline"
                      className={CHIP_CLASS}
                    >
                      <Check className="hidden size-4 in-aria-pressed:inline" aria-hidden="true" />
                      {tCategory(item)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </fieldset>

              {/* Equipment pill chips */}
              <fieldset className="flex flex-col gap-2 border-0 p-0">
                <legend className="mb-1 text-sm font-medium">{t("equipmentLabel")}</legend>
                <ToggleGroup
                  id={`${id}-equipment`}
                  value={equipment ? [equipment] : []}
                  onValueChange={(value) => {
                    const next = value[0] ?? "";
                    setEquipment(next);
                    if (next) clear("equipment");
                  }}
                  aria-describedby={has("equipment") ? errorId("equipment") : undefined}
                  className="flex w-full flex-wrap gap-2"
                >
                  {EQUIPMENT.map((item) => (
                    <ToggleGroupItem
                      key={item}
                      value={item}
                      variant="outline"
                      className={CHIP_CLASS}
                    >
                      <Check className="hidden size-4 in-aria-pressed:inline" aria-hidden="true" />
                      {tEquipment(item)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                {has("equipment") && (
                  <p id={errorId("equipment")} role="alert" className="text-danger text-sm">
                    {t("equipmentRequired")}
                  </p>
                )}
              </fieldset>

              {/* Primary Muscles */}
              <fieldset className="flex flex-col gap-2 border-0 p-0">
                <legend className="mb-1 text-sm font-medium">{t("primaryMusclesLabel")}</legend>
                <ToggleGroup
                  id={`${id}-primary`}
                  multiple
                  value={primary}
                  onValueChange={(value) => {
                    setPrimary(value);
                    if (value.length > 0) clear("primary");
                    setSecondary((prev) => prev.filter((m) => !value.includes(m)));
                  }}
                  aria-describedby={has("primary") ? errorId("primary") : `${id}-primary-hint`}
                  className="flex w-full flex-wrap gap-2"
                >
                  {MUSCLES.map((muscle) => (
                    <ToggleGroupItem
                      key={muscle}
                      value={muscle}
                      variant="outline"
                      className={CHIP_CLASS}
                    >
                      <Check className="hidden size-4 in-aria-pressed:inline" aria-hidden="true" />
                      {tMuscle(muscle)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                {has("primary") ? (
                  <p id={errorId("primary")} role="alert" className="text-danger text-sm">
                    {t("primaryRequired")}
                  </p>
                ) : (
                  <p id={`${id}-primary-hint`} className="text-muted-foreground text-sm">
                    {t("primaryMusclesHint")}
                  </p>
                )}
              </fieldset>

              {/* Collapsible Secondary Muscles */}
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  aria-expanded={showSecondary}
                  className="text-primary h-11 w-fit px-2 text-sm font-semibold lg:h-9"
                  onClick={() => setShowSecondary((prev) => !prev)}
                >
                  {showSecondary ? t("hideSecondary") : t("showSecondary")}
                </Button>

                {showSecondary && (
                  <fieldset className="flex flex-col gap-2 border-0 p-0">
                    <legend className="sr-only">{t("secondaryMusclesLabel")}</legend>
                    <ToggleGroup
                      multiple
                      value={secondary}
                      onValueChange={setSecondary}
                      className="flex w-full flex-wrap gap-2"
                    >
                      {MUSCLES.filter((m) => !primary.includes(m)).map((muscle) => (
                        <ToggleGroupItem
                          key={muscle}
                          value={muscle}
                          variant="outline"
                          className={SECONDARY_CHIP_CLASS}
                        >
                          <Check
                            className="hidden size-3.5 in-aria-pressed:inline"
                            aria-hidden="true"
                          />
                          {tMuscle(muscle)}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </fieldset>
                )}
              </div>

              {/* Step 1 Footer */}
              <div className="flex flex-col gap-2.5 border-t pt-4 sm:flex-row sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-full px-5 text-sm font-semibold lg:h-9"
                  focusableWhenDisabled
                  disabled={saving}
                  onClick={() => void saveExercise()}
                >
                  {saving ? t("saving") : !exercise && saveLabel ? saveLabel : t("saveNow")}
                </Button>
                <Button
                  type="submit"
                  className="h-11 gap-1.5 rounded-full px-5 text-sm font-semibold lg:h-9"
                  disabled={saving}
                >
                  {t("nextStep")}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {/* Coaching Cues */}
              <fieldset className="flex flex-col gap-2.5 border-0 p-0">
                <legend className="sr-only">{t("cuesFieldLabel")}</legend>
                <div className="flex items-center justify-between gap-2">
                  <span aria-hidden="true" className="text-sm font-medium">
                    {t("cuesFieldLabel")}
                  </span>
                  {cues.length < LIMITS.cues && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="text-primary h-11 gap-1 px-2.5 text-sm font-semibold lg:h-9"
                      onClick={() => setCues((prev) => [...prev, { key: uuidv7(), text: "" }])}
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      {t("addCue")}
                    </Button>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  {cues.map((cue, index) => (
                    <div key={cue.key} className="flex items-center gap-2">
                      <Label htmlFor={`${id}-cue-${cue.key}`} className="sr-only">
                        {t("cueLabel", { number: index + 1 })}
                      </Label>
                      <Input
                        id={`${id}-cue-${cue.key}`}
                        value={cue.text}
                        maxLength={LIMITS.cue}
                        placeholder={t("cueLabel", { number: index + 1 })}
                        onChange={(event) => {
                          const text = event.target.value;
                          setCues((prev) =>
                            prev.map((item) => (item.key === cue.key ? { ...item, text } : item)),
                          );
                        }}
                        className="bg-surface h-11 flex-1 rounded-xl text-base"
                      />
                      {cues.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 shrink-0 rounded-full"
                          aria-label={t("removeCue", { number: index + 1 })}
                          onClick={() =>
                            setCues((prev) => prev.filter((item) => item.key !== cue.key))
                          }
                        >
                          <X className="size-4" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </fieldset>

              {/* Demo Video URL */}
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${id}-video`}>{t("videoLabel")}</Label>
                <Input
                  id={`${id}-video`}
                  type="url"
                  inputMode="url"
                  value={videoUrl}
                  maxLength={LIMITS.videoUrl}
                  autoComplete="off"
                  aria-invalid={has("video") || undefined}
                  aria-describedby={has("video") ? errorId("video") : `${id}-video-hint`}
                  onChange={(event) => {
                    setVideoUrl(event.target.value);
                    clear("video");
                  }}
                  className="bg-surface h-11 rounded-xl text-base"
                />
                {has("video") ? (
                  <p id={errorId("video")} role="alert" className="text-danger text-sm">
                    {t("videoInvalid")}
                  </p>
                ) : (
                  <p id={`${id}-video-hint`} className="text-muted-foreground text-sm">
                    {t("videoHint")}
                  </p>
                )}
              </div>

              {/* Step 2 Footer */}
              <div className="flex flex-col gap-2.5 border-t pt-4 sm:flex-row sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 gap-1.5 rounded-full px-4 text-sm font-semibold lg:h-9"
                  disabled={saving}
                  onClick={backToStepOne}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  {t("backStep")}
                </Button>
                <Button
                  type="submit"
                  className="h-11 gap-1.5 rounded-full px-6 text-sm font-semibold lg:h-9"
                  focusableWhenDisabled
                  disabled={saving}
                >
                  <Check className="size-4" aria-hidden="true" />
                  {saving ? t("saving") : exercise ? t("save") : (saveLabel ?? t("create"))}
                </Button>
              </div>
            </div>
          )}
        </form>
      </SheetContent>
    </Sheet>
  );
}
