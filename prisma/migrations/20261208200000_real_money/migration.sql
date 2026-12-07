-- ---------------------------------------------------------------------------
-- Plata real (spec #1, stories 47 to 49): what there is in each channel on the
-- day of the meeting and the note that explains its difference with the book.
-- They live in the reconciliation, so the trigger that freezes a closed one
-- covers them and its RLS applies. The expected balance is not stored: it is
-- added up from the entries.
-- ---------------------------------------------------------------------------

-- AlterTable
ALTER TABLE "reconciliations"
  ADD COLUMN "real_cash" DECIMAL(14,2),
  ADD COLUMN "cash_note" TEXT,
  ADD COLUMN "real_transfer" DECIMAL(14,2),
  ADD COLUMN "transfer_note" TEXT;

-- Real money is never negative, and a note goes with its amount.
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_real_money" CHECK (
  ("real_cash" IS NULL OR "real_cash" >= 0)
  AND ("real_transfer" IS NULL OR "real_transfer" >= 0)
  AND ("cash_note" IS NULL OR "real_cash" IS NOT NULL)
  AND ("transfer_note" IS NULL OR "real_transfer" IS NOT NULL)
);
