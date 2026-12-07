-- ---------------------------------------------------------------------------
-- Traslado al Diezmo de diezmos (spec #1, stories 50 and 51). While the
-- reconciliation is open it holds the amount the treasurer chose, or null
-- while it follows the proposal; closing writes there what was moved. It lives
-- in the reconciliation, so the trigger that freezes a closed one covers it
-- and its RLS applies. The proposal is not stored: it is added up again.
-- ---------------------------------------------------------------------------

-- AlterTable
ALTER TABLE "reconciliations" ADD COLUMN "tithe_transfer" DECIMAL(14,2);

-- Zero is a choice; a negative transfer is not.
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_tithe_transfer" CHECK (
  "tithe_transfer" IS NULL OR "tithe_transfer" >= 0
);
