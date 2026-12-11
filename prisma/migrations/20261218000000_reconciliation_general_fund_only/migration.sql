-- ---------------------------------------------------------------------------
-- The reconciliation compares the real money with the fund General only
-- (issue 173, spec 168, ADR 0004): the money of the set-aside funds is kept
-- apart and leaves by outflows, without an account. What the book says by
-- account, the differences and the control of the minutes count that fund only.
--
-- The reconciliations already closed compared the real money with every fund
-- together, and their minutes must keep their figures: they stay false. None is
-- rewritten: the column comes with false in the rows already there, with no
-- UPDATE on the closed ones, so the trigger that freezes them never acts. The
-- open one, if any, counts the General only, as every reconciliation opened
-- from now on. Nothing is deleted.
-- ---------------------------------------------------------------------------

BEGIN;

ALTER TABLE "reconciliations" ADD COLUMN "general_fund_only" BOOLEAN NOT NULL DEFAULT false;

-- FORCE applies RLS to the owner too: lifted so the migration sees every church.
ALTER TABLE "reconciliations" NO FORCE ROW LEVEL SECURITY;
UPDATE "reconciliations" SET "general_fund_only" = true WHERE "status" = 'OPEN';
ALTER TABLE "reconciliations" FORCE ROW LEVEL SECURITY;

ALTER TABLE "reconciliations" ALTER COLUMN "general_fund_only" SET DEFAULT true;

COMMIT;
