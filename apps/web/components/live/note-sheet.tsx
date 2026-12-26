"use client";

import { NOTE_LIMITS } from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import type { LocalWorkoutNote } from "@/lib/offline/db";
import { addNote, deleteNote, restoreNote, sessionNotes } from "@/lib/offline/notes";

const SHEET_CLASS =
  "max-h-[85dvh] rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-4";

/**
 * Notes and pain flags on one exercise of a workout, or on the whole workout (PRD §15). Saved on
 * the device at once and synced for the coach later, so it works offline.
 */
export function NoteSheet({
  open,
  onOpenChange,
  clientId,
  sessionId,
  exercisePosition,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  sessionId: string;
  /** The exercise's position in the day, or null for the whole workout. */
  exercisePosition: number | null;
  /** What the notes are about: the exercise's name, or the workout's. */
  title: string;
}) {
  const t = useTranslations("Live");
  const id = useId();
  const [body, setBody] = useState("");
  const [pain, setPain] = useState(false);
  // The note just removed, offered back until the next change (no confirm dialogs in live mode).
  const [removed, setRemoved] = useState<LocalWorkoutNote | null>(null);
  const notes = useLiveQuery(
    () => sessionNotes(clientId, sessionId, exercisePosition),
    [clientId, sessionId, exercisePosition],
  );
  const text = body.trim();

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!text) return;
    await addNote(clientId, sessionId, exercisePosition, pain ? "pain" : "note", text, title);
    setRemoved(null);
    setBody("");
    setPain(false);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setRemoved(null);
        onOpenChange(next);
      }}
    >
      <SheetContent
        side="bottom"
        scrollable
        className={SHEET_CLASS}
        closeLabel={t("noteClose")}
        closeClassName="size-12 lg:size-12"
      >
        <SheetHeader>
          <SheetTitle>{t("noteTitle", { name: title })}</SheetTitle>
          <SheetDescription>{t("noteDescription")}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4">
          {notes && notes.length > 0 && (
            <ul aria-label={t("notesList")} className="flex flex-col gap-2">
              {notes.map((note) => (
                <li
                  key={note.id}
                  className="bg-surface flex items-start gap-3 rounded-3xl p-3 pl-4"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    {note.noteKind === "pain" && (
                      <span className="text-danger flex items-center gap-1.5 text-sm font-medium">
                        <TriangleAlert className="size-4" aria-hidden="true" />
                        {t("painFlag")}
                      </span>
                    )}
                    <p className="text-base break-words whitespace-pre-line md:text-sm">
                      {note.body}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 shrink-0 px-3"
                    aria-label={t("noteRemoveLabel", { note: note.body })}
                    onClick={() => {
                      setRemoved(note);
                      void deleteNote(note);
                    }}
                  >
                    {t("noteRemove")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {removed && (
            <div
              aria-live="polite"
              className="bg-surface flex items-center justify-between gap-3 rounded-3xl p-3 pl-4"
            >
              <span className="text-base md:text-sm">{t("noteRemoved")}</span>
              <Button
                type="button"
                variant="outline"
                className="h-12 px-4"
                onClick={() => {
                  void restoreNote(removed);
                  setRemoved(null);
                }}
              >
                {t("noteUndo")}
              </Button>
            </div>
          )}
          <form onSubmit={(event) => void save(event)} className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-body`}>{t("noteLabel")}</Label>
              <Textarea
                id={`${id}-body`}
                value={body}
                maxLength={NOTE_LIMITS.bodyMaxLength}
                rows={3}
                placeholder={t("notePlaceholder")}
                onChange={(event) => setBody(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <Toggle
                variant="outline"
                pressed={pain}
                onPressedChange={setPain}
                className="aria-pressed:border-danger aria-pressed:bg-danger/20 aria-pressed:text-foreground aria-pressed:hover:text-foreground aria-pressed:[&_svg]:text-danger bg-surface h-12 justify-center gap-2 rounded-full border-transparent px-5 text-base lg:h-12"
              >
                {pain ? (
                  <Check className="size-5" aria-hidden="true" />
                ) : (
                  <TriangleAlert className="size-5" aria-hidden="true" />
                )}
                {pain ? t("notePainOn") : t("notePain")}
              </Toggle>
              <Button
                type="submit"
                className="h-12 rounded-full text-base md:px-6 lg:h-12"
                disabled={!text}
              >
                {pain ? t("noteSavePain") : t("noteSave")}
              </Button>
            </div>
          </form>
        </div>
      </SheetContent>
    </Sheet>
  );
}
