"use client";

import { NOTE_LIMITS } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { type FormEvent, type RefObject, useId, useState } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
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
import { api } from "@/lib/api";

export interface NoteReply {
  id: string;
  coachId: string;
  coachName: string;
  body: string;
  createdAt: string;
}

export interface ReplyTarget {
  id: string;
  kind: "note" | "pain";
  body: string;
  /** The coach's reply so far. */
  reply: NoteReply | null;
}

/** What the coach did to notes on this screen since it loaded (PRD §15). */
export interface NoteReview {
  clientId: string;
  /** Pain flags reviewed, on their own or by replying. */
  acknowledged: ReadonlySet<string>;
  /** The coach's reply by note, or null once taken back. */
  replies: ReadonlyMap<string, NoteReply | null>;
  onAcknowledged: (noteId: string) => void;
  onReplied: (noteId: string, reply: NoteReply | null) => void;
}

/** Keeps the lists on one screen in step: a flag reviewed in one is reviewed in the other. */
export function useNoteReview(clientId: string): NoteReview {
  const [acknowledged, setAcknowledged] = useState<ReadonlySet<string>>(new Set());
  const [replies, setReplies] = useState<ReadonlyMap<string, NoteReply | null>>(new Map());
  const onAcknowledged = (noteId: string) => setAcknowledged((prev) => new Set([...prev, noteId]));
  return {
    clientId,
    acknowledged,
    replies,
    onAcknowledged,
    onReplied: (noteId, reply) => {
      setReplies((prev) => new Map([...prev, [noteId, reply]]));
      if (reply) onAcknowledged(noteId);
    },
  };
}

type Outcome = "ok" | "gone" | "failed";

async function putReply(
  clientId: string,
  noteId: string,
  body: string,
): Promise<{ outcome: "ok"; reply: NoteReply } | { outcome: "gone" | "failed" }> {
  try {
    const res = await api.clients[":clientId"].notes[":noteId"].reply.$put({
      param: { clientId, noteId },
      json: { body },
    });
    if (res.ok) return { outcome: "ok", reply: (await res.json()).reply };
    return { outcome: res.status === 404 ? "gone" : "failed" };
  } catch {
    return { outcome: "failed" };
  }
}

async function deleteReply(clientId: string, noteId: string): Promise<Outcome> {
  try {
    const res = await api.clients[":clientId"].notes[":noteId"].reply.$delete({
      param: { clientId, noteId },
    });
    return res.ok ? "ok" : "failed";
  } catch {
    return "failed";
  }
}

const QUICK_REPLIES = {
  note: ["quickNote1", "quickNote2", "quickNote3"],
  pain: ["quickPain1", "quickPain2", "quickPain3"],
} as const;

/**
 * The coach answering a note or pain flag (PRD §15): `openFor` shows the sheet for one note, a
 * quick reply sends with one tap, and the toast can undo it.
 */
export function useNoteReply({
  clientId,
  onReplied,
  finalFocus,
}: {
  clientId: string;
  /** After each change to the reply; null when it was taken back. */
  onReplied: (noteId: string, reply: NoteReply | null) => void;
  /** Where focus goes after the sheet, when the button that opened it is gone. */
  finalFocus?: RefObject<HTMLElement | null>;
}) {
  const t = useTranslations("NoteReply");
  const [target, setTarget] = useState<ReplyTarget | null>(null);

  async function undo(note: ReplyTarget) {
    if (note.reply) {
      const result = await putReply(clientId, note.id, note.reply.body);
      if (result.outcome !== "ok") return void toast.error(t("undoFailed"));
      return onReplied(note.id, result.reply);
    }
    if ((await deleteReply(clientId, note.id)) !== "ok") return void toast.error(t("undoFailed"));
    onReplied(note.id, null);
  }

  const withUndo = (note: ReplyTarget, message: string) =>
    toast(message, { action: { label: t("undo"), onClick: () => void undo(note) } });

  async function send(note: ReplyTarget, body: string): Promise<Outcome> {
    const result = await putReply(clientId, note.id, body);
    if (result.outcome !== "ok") return result.outcome;
    setTarget(null);
    onReplied(note.id, result.reply);
    withUndo(note, t("sent"));
    return "ok";
  }

  async function remove(note: ReplyTarget): Promise<Outcome> {
    const outcome = await deleteReply(clientId, note.id);
    if (outcome !== "ok") return outcome;
    setTarget(null);
    onReplied(note.id, null);
    withUndo(note, t("removed"));
    return "ok";
  }

  return {
    openFor: setTarget,
    sheet: (
      <Sheet open={target !== null} onOpenChange={(isOpen) => !isOpen && setTarget(null)}>
        <SheetContent
          side="bottom"
          scrollable
          className={FOOD_SHEET_CLASS}
          closeLabel={t("close")}
          finalFocus={finalFocus}
        >
          {target && (
            <ReplyForm
              key={target.id}
              note={target}
              onSend={(body) => send(target, body)}
              onRemove={() => remove(target)}
            />
          )}
        </SheetContent>
      </Sheet>
    ),
  };
}

function ReplyForm({
  note,
  onSend,
  onRemove,
}: {
  note: ReplyTarget;
  onSend: (body: string) => Promise<Outcome>;
  onRemove: () => Promise<Outcome>;
}) {
  const t = useTranslations("NoteReply");
  const id = useId();
  const [body, setBody] = useState(note.reply?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Exclude<Outcome, "ok"> | null>(null);
  const text = body.trim();
  const unchanged = text === note.reply?.body;

  async function run(action: () => Promise<Outcome>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const outcome = await action();
    setBusy(false);
    if (outcome !== "ok") setError(outcome);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (text && !unchanged) void run(() => onSend(text));
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle className="text-xl font-bold tracking-tight">
          {note.reply ? t("changeTitle") : t("title")}
        </SheetTitle>
        <SheetDescription className="line-clamp-4 text-base wrap-break-word whitespace-pre-line">
          {t("quote", { text: note.body })}
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-5 px-4 pb-1">
        {!note.reply && (
          <ul
            aria-label={t("quickReplies")}
            className="flex flex-col gap-2 md:flex-row md:flex-wrap"
          >
            {QUICK_REPLIES[note.kind].map((key) => (
              <li key={key}>
                <Button
                  type="button"
                  variant="secondary"
                  className="bg-surface h-auto min-h-12 w-full justify-start rounded-2xl px-4 py-2.5 text-left text-base font-medium whitespace-normal md:w-auto lg:h-auto"
                  focusableWhenDisabled
                  disabled={busy}
                  onClick={() => void run(() => onSend(t(key)))}
                >
                  {t(key)}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-body`}>{note.reply ? t("yourReply") : t("ownWords")}</Label>
            <Textarea
              id={`${id}-body`}
              value={body}
              maxLength={NOTE_LIMITS.bodyMaxLength}
              rows={3}
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
          {error && <ErrorNotice>{t(error)}</ErrorNotice>}
          <div className="flex flex-col gap-2 md:flex-row-reverse">
            <Button
              type="submit"
              className="h-12 rounded-full text-base md:px-6 lg:h-12"
              focusableWhenDisabled
              disabled={busy || !text || unchanged}
            >
              {busy ? t("sending") : note.reply ? t("change") : t("send")}
            </Button>
            {note.reply && (
              <Button
                type="button"
                variant="ghost"
                className="h-12 rounded-full text-base md:px-5 lg:h-12"
                focusableWhenDisabled
                disabled={busy}
                onClick={() => void run(onRemove)}
              >
                {t("remove")}
              </Button>
            )}
          </div>
        </form>
      </div>
    </>
  );
}
