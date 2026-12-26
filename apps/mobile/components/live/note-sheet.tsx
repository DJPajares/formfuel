import { NOTE_LIMITS, type WorkoutNoteRecord } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { Text, TextInput } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { addNote, removeNote, restoreNote } from "../../lib/live";
import { Button } from "../button";
import { useColors } from "../colors";
import { INPUT } from "../field";
import { Sheet, SheetBody } from "../sheet";

export type NoteDraft = { body: string; pain: boolean };
export const EMPTY_NOTE: NoteDraft = { body: "", pain: false };

/** Notes and pain flags on one exercise, or on the whole workout (PRD §15). Works offline. */
export function NoteSheet({
  clientId,
  sessionId,
  position,
  name,
  notes,
  draft,
  onDraft,
  onClose,
}: {
  clientId: string;
  sessionId: string;
  /** The exercise's position in the day, or null for the whole workout. */
  position: number | null;
  /** The exercise's name, or the workout's. */
  name: string;
  notes: readonly WorkoutNoteRecord[];
  draft: NoteDraft;
  onDraft: (draft: NoteDraft) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  /** The note just removed, offered back until the next change. */
  const [removed, setRemoved] = useState<WorkoutNoteRecord | null>(null);
  const { pain } = draft;
  const body = draft.body.trim();

  function save() {
    addNote(clientId, sessionId, { position, name, kind: pain ? "pain" : "note", body });
    AccessibilityInfo.announceForAccessibility(t(pain ? "painSaved" : "noteSaved"));
    setRemoved(null);
    onDraft(EMPTY_NOTE);
  }

  return (
    <Sheet
      title={t("noteTitle", { name })}
      description={t("noteDescription")}
      closeLabel={t("noteClose")}
      onClose={onClose}
    >
      <SheetBody>
        {notes.length > 0 && (
          <View accessibilityLabel={t("notesList")} className="gap-2">
            {notes.map((note) => (
              <View
                key={note.id}
                className="flex-row items-center gap-2 rounded-3xl bg-surface py-1 pl-4 pr-1"
              >
                <View className="flex-1 gap-1 py-2">
                  {note.noteKind === "pain" && (
                    <View className="flex-row items-center gap-1.5">
                      <TriangleAlert size={16} color={colors.danger} />
                      <Text className="text-sm font-semibold text-danger">{t("painFlag")}</Text>
                    </View>
                  )}
                  <Text className="text-base text-foreground">{note.body}</Text>
                  {/* Written before or after a swap. */}
                  {note.subjectName !== name && (
                    <Text className="text-sm text-muted-foreground">{note.subjectName}</Text>
                  )}
                </View>
                <Button
                  fit
                  variant="ghost"
                  label={t("noteRemove")}
                  accessibilityLabel={t("noteRemoveLabel", { note: note.body })}
                  onPress={() => {
                    setRemoved(removeNote(clientId, note));
                    AccessibilityInfo.announceForAccessibility(t("noteRemoved"));
                  }}
                />
              </View>
            ))}
          </View>
        )}
        {removed && (
          <View className="flex-row items-center gap-2 rounded-3xl bg-surface py-1 pl-4 pr-1">
            <Text className="flex-1 text-base text-foreground">{t("noteRemoved")}</Text>
            <Button
              fit
              variant="ghost"
              label={t("noteUndo")}
              onPress={() => {
                restoreNote(clientId, removed);
                setRemoved(null);
              }}
            />
          </View>
        )}
        <TextInput
          accessibilityLabel={t("noteLabel")}
          placeholder={t("notePlaceholder")}
          value={draft.body}
          maxLength={NOTE_LIMITS.bodyMaxLength}
          multiline
          textAlignVertical="top"
          onChangeText={(text) => onDraft({ body: text, pain })}
          className={`${INPUT} max-h-40 min-h-24 py-3`}
        />
        <Press
          accessibilityRole="checkbox"
          accessibilityState={{ checked: pain }}
          onPress={() => onDraft({ body: draft.body, pain: !pain })}
          className={`min-h-12 flex-row items-center gap-2 justify-center rounded-full px-5 active:opacity-80 ${
            pain ? "bg-danger/20" : "bg-surface"
          }`}
        >
          {pain ? (
            <Check size={20} color={colors.danger} />
          ) : (
            <TriangleAlert size={20} color={colors["muted-foreground"]} />
          )}
          <Text
            className={`shrink text-base font-semibold ${pain ? "text-danger" : "text-foreground"}`}
          >
            {t(pain ? "notePainOn" : "notePain")}
          </Text>
        </Press>
      </SheetBody>
      <View className="flex-row">
        <Button
          large
          label={t(pain ? "noteSavePain" : "noteSave")}
          disabled={!body}
          onPress={save}
        />
      </View>
    </Sheet>
  );
}
