-- ---------------------------------------------------------------------------
-- Efectivo suelto (spec #1, story 45): one cash offering per reconciliation,
-- marked with the reconciliation it was counted in. The foreign key goes
-- through church_id, like the others: RLS does not filter foreign key checks.
-- The mark does not reconcile the entry: it stays pending until the closing.
-- ---------------------------------------------------------------------------

-- AlterTable
ALTER TABLE "entries" ADD COLUMN "loose_cash_of_id" UUID;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_loose_cash_of_id_fkey" FOREIGN KEY ("church_id", "loose_cash_of_id") REFERENCES "reconciliations"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Only one per reconciliation, and it is a cash income without a member.
CREATE UNIQUE INDEX "entries_one_loose_cash" ON "entries"("church_id", "loose_cash_of_id") WHERE "loose_cash_of_id" IS NOT NULL;

ALTER TABLE "entries" ADD CONSTRAINT "entries_loose_cash_fields" CHECK (
  "loose_cash_of_id" IS NULL OR ("type" = 'INCOME' AND "channel" = 'CASH' AND "member_id" IS NULL)
);
