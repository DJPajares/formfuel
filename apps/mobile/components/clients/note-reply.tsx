import { NOTE_LIMITS } from "@formfuel/shared";
import { type ReactNode, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { type NoteReply, removeReply, sendReply } from "../../lib/replies";
import { Button } from "../button";
import { FieldError, INPUT } from "../field";
import type { Notice } from "../notice-bar";
import { Press } from "../press";
import { Sheet, SheetBody } from "../sheet";
import { Text, TextInput } from "../text";

export type ReplyTarget = {
  id: string;
  kind: "note" | "pain";
  body: string;
  /** The coach's reply so far. */
  reply: NoteReply | null;
};

/** For the coach's lists of notes: opens the sheet, and what changed since they loaded. */
export type NoteReview = {
  openFor: (note: ReplyTarget) => void;
  /** The coach's reply by note, or null once taken back. */
  replies: ReadonlyMap<string, NoteReply | null>;
  /** Pain flags reviewed by answering them, or open again: false. */
  reviewed: ReadonlyMap<string, boolean>;
};

/**
 * The coach answering notes and pain flags (PRD §15): `openFor` shows the sheet for one, a quick
 * reply sends with one tap, and the notice can undo it.
 */
export function useNoteReply({
  clientId,
  setNotice,
  onReviewed,
}: {
  clientId: string;
  setNotice: (notice: Notice | null) => void;
  /** Answering a pain flag reviews it, and taking that back opens it again: false. */
  onReviewed?: (noteId: string, reviewed: boolean) => void;
}) {
  const t = useTranslations("NoteReply");
  const { account } = useAccount();
  const [target, setTarget] = useState<ReplyTarget | null>(null);
  const [replies, setReplies] = useState<NoteReview["replies"]>(new Map());
  const [reviewed, setReviewed] = useState<NoteReview["reviewed"]>(new Map());

  function changed(noteId: string, reply: NoteReply | null, done: boolean) {
    setReplies((prev) => new Map([...prev, [noteId, reply]]));
    setReviewed((prev) => new Map([...prev, [noteId, done]]));
    onReviewed?.(noteId, done);
  }
  function say(notice: Notice) {
    AccessibilityInfo.announceForAccessibility(notice.text);
    setNotice(notice);
  }

  async function undo(note: ReplyTarget) {
    setNotice(null);
    const before = note.reply;
    if (before) {
      const sent = await sendReply(account.id, clientId, note.id, before.body);
      if (sent.outcome !== "ok") return say({ text: t("undoFailed") });
      return changed(note.id, sent.reply, true);
    }
    const removed = await removeReply(account.id, clientId, note.id);
    if (removed.outcome !== "ok") return say({ text: t("undoFailed") });
    changed(note.id, null, removed.reviewed);
  }

  /** What went wrong, or null when it was sent. */
  async function send(note: ReplyTarget, body: string) {
    const result = await sendReply(account.id, clientId, note.id, body);
    if (result.outcome !== "ok") return result.outcome;
    setTarget(null);
    changed(note.id, result.reply, true);
    say({ text: t("sent"), undo: () => void undo(note) });
    return null;
  }
  async function remove(note: ReplyTarget) {
    const result = await removeReply(account.id, clientId, note.id);
    if (result.outcome !== "ok") return result.outcome;
    setTarget(null);
    changed(note.id, null, result.reviewed);
    say({ text: t("removed"), undo: () => void undo(note) });
    return null;
  }

  const close = () => setTarget(null);
  /** For inside a sheet that is already open: an iPhone can't change one for another. */
  const form = target && (
    <ReplyForm
      key={target.id}
      note={target}
      onSend={(body) => send(target, body)}
      onRemove={() => remove(target)}
    />
  );
  const review: NoteReview = { openFor: setTarget, replies, reviewed };
  return {
    review,
    form,
    close,
    sheet: target && (
      <Sheet
        title={t(target.reply ? "changeTitle" : "title")}
        closeLabel={t("close")}
        onClose={close}
      >
        {form}
      </Sheet>
    ),
  };
}

const QUICK_REPLIES = {
  note: ["quickNote1", "quickNote2", "quickNote3"],
  pain: ["quickPain1", "quickPain2", "quickPain3"],
} as const;

type Problem = "gone" | "failed";

function ReplyForm({
  note,
  onSend,
  onRemove,
}: {
  note: ReplyTarget;
  onSend: (body: string) => Promise<Problem | null>;
  onRemove: () => Promise<Problem | null>;
}): ReactNode {
  const t = useTranslations("NoteReply");
  const [body, setBody] = useState(note.reply?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const text = body.trim();

  async function run(action: () => Promise<Problem | null>) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const outcome = await action();
    setBusy(false);
    setProblem(outcome);
  }

  return (
    <>
      <SheetBody>
        <Text className="text-base text-muted-foreground">{t("quote", { text: note.body })}</Text>
        {!note.reply &&
          QUICK_REPLIES[note.kind].map((key) => (
            <Press
              key={key}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => void run(() => onSend(t(key)))}
              className="min-h-12 justify-center rounded-2xl bg-card px-4 py-2.5 active:opacity-80"
            >
              <Text className="text-base font-medium text-card-foreground">{t(key)}</Text>
            </Press>
          ))}
        <Text className="mt-1 text-sm font-medium text-foreground">
          {t(note.reply ? "yourReply" : "ownWords")}
        </Text>
        <TextInput
          accessibilityLabel={t("yourReply")}
          value={body}
          maxLength={NOTE_LIMITS.bodyMaxLength}
          multiline
          textAlignVertical="top"
          onChangeText={setBody}
          className={`${INPUT} max-h-40 min-h-24 py-3`}
        />
        {problem && <FieldError>{t(problem)}</FieldError>}
      </SheetBody>
      <View className="flex-row gap-2">
        {note.reply && (
          <Button
            large
            variant="card"
            label={t("remove")}
            disabled={busy}
            onPress={() => void run(onRemove)}
          />
        )}
        <Button
          large
          label={t(busy ? "sending" : note.reply ? "change" : "send")}
          disabled={busy || !text || text === note.reply?.body}
          onPress={() => void run(() => onSend(text))}
        />
      </View>
    </>
  );
}
