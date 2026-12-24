-- Phones that get alerts when the app is closed (ADR 0005). Additive: the API running before this
-- release doesn't know the table.
CREATE TABLE "formfuel"."PushDevice" (
    "token" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "notifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "registeredAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("token")
);

CREATE INDEX "PushDevice_userId_idx" ON "formfuel"."PushDevice"("userId");

ALTER TABLE "formfuel"."PushDevice"
  ADD CONSTRAINT "PushDevice_userId_fkey" FOREIGN KEY ("userId")
  REFERENCES "formfuel"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Product data is read and written only through the API (PRD §3.6).
ALTER TABLE "formfuel"."PushDevice" ENABLE ROW LEVEL SECURITY;
