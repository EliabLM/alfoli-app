-- ---------------------------------------------------------------------------
-- Efectivo contado (spec 128, stories 1 to 9): the total of bills counted at
-- the meeting. It is not an entry and changes no balance. It lives in the
-- reconciliation, so the trigger that freezes a closed one covers it and its
-- RLS applies. The difference is not stored: it is added up from the entries
-- the reconciliation took.
-- ---------------------------------------------------------------------------

-- AlterTable
ALTER TABLE "reconciliations" ADD COLUMN "counted_cash" DECIMAL(14,2);

-- Nothing counted is null, never zero.
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_counted_cash" CHECK ("counted_cash" IS NULL OR "counted_cash" > 0);
