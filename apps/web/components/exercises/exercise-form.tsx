"use client";

import {
  EQUIPMENT,
  EXERCISE_LIMITS,
  isEquipment,
  MUSCLES,
  type Muscle,
  parseExerciseVideo,
  uuidv7,
} from "@formfuel/shared";
import { Check, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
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
  "gap-1.5 aria-pressed:font-semibold border-border bg-surface-raised/40 text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-foreground h-11 px-3 lg:h-9";

/**
 * Create or edit one of the coach's own exercises (PRD §7.1): a bottom sheet on phone, a centered
 * dialog on tablet and desktop. Mount it with a `key` per exercise so each open starts fresh.
 */
export function ExerciseForm({
  open,
  onOpenChange,
  exercise,
  initialName,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The exercise to edit, or null to create one. */
  exercise: LibraryExercise | null;
  /** Prefills the name when creating, for example from the plan builder's add bar. */
  initialName?: string;
  onSaved: (exercise: LibraryExercise) => void;
}) {
  const t = useTranslations("Exercises");
  const tMuscle = useTranslations("Muscles");
  const tEquipment = useTranslations("Equipment");
  const id = useId();
  const nameRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(exercise?.name ?? initialName ?? "");
  const [primary, setPrimary] = useState<string[]>(exercise?.primaryMuscles ?? []);
  const [secondary, setSecondary] = useState<string[]>(exercise?.secondaryMuscles ?? []);
  const [equipment, setEquipment] = useState<string | null>(exercise?.equipment ?? null);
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

  const equipmentItems = EQUIPMENT.map((value) => ({ value, label: tEquipment(value) }));

  function validate(): FieldError[] {
    const found: FieldError[] = [];
    if (!name.trim()) found.push("name");
    if (primary.length === 0) found.push("primary");
    if (!equipment || !isEquipment(equipment)) found.push("equipment");
    if (videoUrl.trim() && !parseExerciseVideo(videoUrl)) found.push("video");
    return found;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    setSaveError(null);
    if (found.length > 0) {
      // The muscle group itself can't take focus; its first chip can.
      const first = document.getElementById(`${id}-${found[0]}`);
      (found[0] === "primary" ? first?.querySelector("button") : first)?.focus();
      return;
    }
    const json = {
      name: name.trim(),
      primaryMuscles: primary as Muscle[],
      secondaryMuscles: secondary.filter((m) => !primary.includes(m)) as Muscle[],
      equipment: equipment as (typeof EQUIPMENT)[number],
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
  // A field's error clears as soon as the coach changes it.
  const clear = (field: FieldError) => setErrors((prev) => prev.filter((e) => e !== field));
  const errorId = (field: FieldError) => `${id}-${field}-error`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        initialFocus={nameRef}
        closeLabel={t("formClose")}
        className="bg-surface top-auto bottom-0 left-0 flex max-h-[90dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none rounded-t-2xl p-0 text-base sm:max-w-none data-closed:slide-out-to-bottom-8 data-open:slide-in-from-bottom-8 md:top-1/2 md:bottom-auto md:left-1/2 md:max-w-xl md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:data-closed:slide-out-to-bottom-0 md:data-open:slide-in-from-bottom-0"
      >
        <form
          noValidate
          onSubmit={(event) => void submit(event)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex flex-col gap-1 p-4 pr-14 md:p-5 md:pr-14">
            <DialogTitle className="text-lg leading-normal font-semibold">
              {exercise ? t("formEditTitle") : t("formCreateTitle")}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground text-base md:text-sm">
              {t("formDescription")}
            </DialogDescription>
          </div>

          <ScrollShadow className="flex min-h-0 flex-1 flex-col gap-6 px-4 pb-4 md:px-5">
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
                className="h-11 text-base lg:h-9 lg:text-sm"
              />
              {has("name") && (
                <p id={errorId("name")} role="alert" className="text-danger text-sm">
                  {t("nameRequired")}
                </p>
              )}
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{t("primaryMusclesLabel")}</legend>
              <ToggleGroup
                id={`${id}-primary`}
                multiple
                value={primary}
                onValueChange={(value) => {
                  setPrimary(value);
                  clear("primary");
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

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{t("secondaryMusclesLabel")}</legend>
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
                    className={CHIP_CLASS}
                  >
                    <Check className="hidden size-4 in-aria-pressed:inline" aria-hidden="true" />
                    {tMuscle(muscle)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </fieldset>

            <div className="flex flex-col gap-2">
              <Label id={`${id}-equipment-label`}>{t("equipmentLabel")}</Label>
              <Select
                items={equipmentItems}
                value={equipment}
                onValueChange={(value) => {
                  setEquipment(value);
                  clear("equipment");
                }}
              >
                <SelectTrigger
                  id={`${id}-equipment`}
                  aria-labelledby={`${id}-equipment-label`}
                  aria-invalid={has("equipment") || undefined}
                  aria-describedby={has("equipment") ? errorId("equipment") : undefined}
                  className="h-11 w-full md:max-w-xs lg:h-9"
                >
                  <SelectValue placeholder={t("equipmentPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {equipmentItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {has("equipment") && (
                <p id={errorId("equipment")} role="alert" className="text-danger text-sm">
                  {t("equipmentRequired")}
                </p>
              )}
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{t("cuesFieldLabel")}</legend>
              <ol className="flex flex-col gap-2">
                {cues.map((cue, index) => (
                  <li key={cue.key} className="flex items-center gap-2">
                    <Input
                      value={cue.text}
                      maxLength={LIMITS.cue}
                      aria-label={t("cueLabel", { number: index + 1 })}
                      onChange={(event) => {
                        const text = event.target.value;
                        setCues((prev) =>
                          prev.map((c) => (c.key === cue.key ? { ...c, text } : c)),
                        );
                      }}
                      className="h-11 flex-1 text-base lg:h-9 lg:text-sm"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 shrink-0 lg:size-9"
                      aria-label={t("removeCue", { number: index + 1 })}
                      onClick={() =>
                        setCues((prev) =>
                          prev.length === 1
                            ? [{ key: uuidv7(), text: "" }]
                            : prev.filter((c) => c.key !== cue.key),
                        )
                      }
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ol>
              {cues.length < LIMITS.cues && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 gap-1.5 self-start lg:h-9"
                  onClick={() => setCues((prev) => [...prev, { key: uuidv7(), text: "" }])}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {t("addCue")}
                </Button>
              )}
            </fieldset>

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
                className="h-11 text-base lg:h-9 lg:text-sm"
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

            {saveError && (
              <ErrorNotice>
                {saveError === "gone"
                  ? t("saveGone")
                  : saveError === "invalid"
                    ? t("saveInvalid")
                    : t("saveFailed")}
              </ErrorNotice>
            )}
          </ScrollShadow>

          <div className="flex flex-col-reverse gap-2 border-t p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:flex-row md:justify-end md:p-5">
            <Button
              type="button"
              variant="ghost"
              className="h-11 lg:h-9"
              onClick={() => onOpenChange(false)}
            >
              {t("cancel")}
            </Button>
            <Button type="submit" className="h-11 lg:h-9" focusableWhenDisabled disabled={saving}>
              {saving ? t("saving") : exercise ? t("save") : t("create")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
