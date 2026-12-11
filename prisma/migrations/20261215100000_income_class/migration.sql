-- ---------------------------------------------------------------------------
-- The class of an income, tithe or offering (issue #162). It only adds: the
-- column is empty for every entry already saved, and the app of before, which
-- writes the tithes in the fund of tithes and the offerings in that of
-- offerings, keeps working. The next migration moves them to the fund General.
-- ---------------------------------------------------------------------------

BEGIN;

ALTER TABLE "entries" ADD COLUMN "income_class" "IncomeClass";

-- Only an income has a class: its reversal copies it, and an opening balance of
-- the funds of before keeps where it came from.
ALTER TABLE "entries" ADD CONSTRAINT "entries_income_class" CHECK (
  "income_class" IS NULL OR "type" IN ('INCOME', 'OPENING_BALANCE', 'REVERSAL')
);

-- One fund General per church, as one Diezmo de diezmos.
CREATE UNIQUE INDEX "funds_one_general_per_church" ON "funds"("church_id") WHERE "kind" = 'GENERAL';

COMMIT;
