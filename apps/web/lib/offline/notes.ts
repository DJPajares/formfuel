import { type WorkoutNoteKind, uuidv7 } from "@formfuel/shared";
import { db, enqueue, type LocalWorkoutNote } from "./db";
import { requestSync } from "./sync";

// Notes and pain flags written during a workout (PRD §15). Like sets, each one lands on the
// device first and syncs in the background, so a pain flag added offline reaches the coach once
// the phone is back online (PRD §20.1).

async function writeNote(note: LocalWorkoutNote): Promise<void> {
  await db.transaction("rw", db.notes, db.outbox, async () => {
    await db.notes.put(note);
    await enqueue("note", note.id, note.clientId);
  });
  requestSync();
}

/**
 * Adds a note to a session, or to one exercise of it when `exercisePosition` is given.
 * `body` is already trimmed and not empty.
 */
export function addNote(
  clientId: string,
  sessionId: string,
  exercisePosition: number | null,
  noteKind: WorkoutNoteKind,
  body: string,
  /** The exercise's name, or the workout's title, as shown: kept with the note for the coach. */
  subjectName: string,
): Promise<void> {
  const now = new Date();
  const iso = now.toISOString();
  return writeNote({
    id: uuidv7(now.getTime()),
    clientId,
    subject: exercisePosition === null ? "session" : "loggedExercise",
    subjectId: sessionId,
    subjectPosition: exercisePosition,
    subjectName,
    noteKind,
    body,
    createdAt: iso,
    updatedAt: iso,
    deletedAt: null,
  });
}

/** Removes a note: a soft delete that syncs like any change. */
export function deleteNote(note: LocalWorkoutNote): Promise<void> {
  const now = new Date().toISOString();
  return writeNote({ ...note, updatedAt: now, deletedAt: now });
}

/** Undoes a removal: the same note comes back, as a newer change. */
export function restoreNote(note: LocalWorkoutNote): Promise<void> {
  return writeNote({ ...note, updatedAt: new Date().toISOString(), deletedAt: null });
}

/** The live notes on a session, or on one of its exercises, oldest first. */
export async function sessionNotes(
  clientId: string,
  sessionId: string,
  exercisePosition: number | null,
): Promise<LocalWorkoutNote[]> {
  const rows = await db.notes.where({ subjectId: sessionId }).toArray();
  return rows
    .filter(
      (row) =>
        row.clientId === clientId &&
        row.deletedAt === null &&
        row.subjectPosition === exercisePosition,
    )
    .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
}
