-- ---------------------------------------------------------------------------
-- Issue 165 of spec 156: closing a reconciliation passes its distribution to
-- the book. Each part with money of each line becomes an expense of the fund
-- General or a transfer between funds, and points to its line. The mark says
-- what the closing created, so its minutes compare the real money with the
-- book before the distribution and read the distribution line by line.
--
-- Only an expense or a transfer between funds comes from a line: an income
-- marked so would leave the tithes or the offerings. A reversal does not copy
-- it. Nothing is written in the entries there are: every one stays unmarked,
-- and the minutes of before read as they did. It only adds.
-- ---------------------------------------------------------------------------

BEGIN;

ALTER TABLE "entries" ADD COLUMN IF NOT EXISTS "distribution_line_id" UUID;

ALTER TABLE "entries" DROP CONSTRAINT IF EXISTS "entries_church_id_distribution_line_id_fkey";
ALTER TABLE "entries"
  -- With the church, so an entry cannot point to a line of another church.
  ADD CONSTRAINT "entries_church_id_distribution_line_id_fkey" FOREIGN KEY ("church_id", "distribution_line_id")
    REFERENCES "distribution_lines"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "entries" DROP CONSTRAINT IF EXISTS "entries_distribution_goes_out";
ALTER TABLE "entries"
  ADD CONSTRAINT "entries_distribution_goes_out" CHECK ("distribution_line_id" IS NULL OR "type" IN ('EXPENSE', 'FUND_TRANSFER'));

CREATE INDEX IF NOT EXISTS "entries_church_id_distribution_line_id_idx" ON "entries"("church_id", "distribution_line_id");

COMMIT;
