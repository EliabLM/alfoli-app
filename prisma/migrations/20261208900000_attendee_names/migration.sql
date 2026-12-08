-- ---------------------------------------------------------------------------
-- The minutes keep the name each attendee had at the meeting (spec #79, story
-- 20), so a closed one does not change if someone changes their name later.
-- The attendees already saved take the name their user has now: nothing older
-- is known. The column is then required, and no attendee is deleted. Running it
-- again changes nothing. FORCE applies RLS to the owner too, and the attendees
-- of a closed reconciliation are frozen by a trigger: both are lifted only for
-- this change, in one transaction.
-- ---------------------------------------------------------------------------

BEGIN;

ALTER TABLE "reconciliation_attendees" ADD COLUMN IF NOT EXISTS "name" TEXT;

ALTER TABLE "reconciliation_attendees" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "reconciliation_attendees" DISABLE TRIGGER "reconciliation_attendees_closed_frozen";

UPDATE "reconciliation_attendees" a SET "name" = u."name"
FROM "users" u
WHERE u."id" = a."user_id" AND a."name" IS NULL;

ALTER TABLE "reconciliation_attendees" ENABLE TRIGGER "reconciliation_attendees_closed_frozen";
ALTER TABLE "reconciliation_attendees" FORCE ROW LEVEL SECURITY;

ALTER TABLE "reconciliation_attendees" ALTER COLUMN "name" SET NOT NULL;

COMMIT;
