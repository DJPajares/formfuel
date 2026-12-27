-- A coach's reply to a client's note or pain flag (PRD §15): one per coach on each note, which a
-- new one replaces. "seenAt" is when the client put it away on Today. Expand only.
CREATE TABLE "formfuel"."NoteReply" (
    "id" UUID NOT NULL,
    "noteId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMPTZ(3),

    CONSTRAINT "NoteReply_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "NoteReply_noteId_authorId_key" ON "formfuel"."NoteReply"("noteId", "authorId");
CREATE INDEX "NoteReply_authorId_idx" ON "formfuel"."NoteReply"("authorId");

ALTER TABLE "formfuel"."NoteReply"
  ADD CONSTRAINT "NoteReply_noteId_fkey" FOREIGN KEY ("noteId")
  REFERENCES "formfuel"."Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "formfuel"."NoteReply"
  ADD CONSTRAINT "NoteReply_authorId_fkey" FOREIGN KEY ("authorId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Product data is read and written only through the API (PRD §3.6).
ALTER TABLE "formfuel"."NoteReply" ENABLE ROW LEVEL SECURITY;
