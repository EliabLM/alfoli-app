-- ---------------------------------------------------------------------------
-- Transfers recorded in the count (spec #128, stories 18 to 24): the count
-- tells them apart from the ones recorded in the book, so each is marked with
-- the reconciliation it was recorded in. The foreign key goes through
-- church_id, like the others: RLS does not filter foreign key checks. The mark
-- does not reconcile the entry: it stays pending until the closing.
-- ---------------------------------------------------------------------------

-- AlterTable
ALTER TABLE "entries" ADD COLUMN "counted_transfer_of_id" UUID;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_counted_transfer_of_id_fkey" FOREIGN KEY ("church_id", "counted_transfer_of_id") REFERENCES "reconciliations"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "entries" ADD CONSTRAINT "entries_counted_transfer_fields" CHECK (
  "counted_transfer_of_id" IS NULL OR ("type" = 'INCOME' AND "channel" = 'TRANSFER')
);
