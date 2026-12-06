-- AlterEnum
ALTER TYPE "EntryType" ADD VALUE 'FUND_TRANSFER';
ALTER TYPE "EntryType" ADD VALUE 'CHANNEL_TRANSFER';

-- AlterTable
ALTER TABLE "entries" ADD COLUMN "to_fund_id" UUID,
ADD COLUMN "to_channel" "Channel";

-- CreateIndex
CREATE INDEX "entries_church_id_to_fund_id_idx" ON "entries"("church_id", "to_fund_id");

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_to_fund_id_fkey" FOREIGN KEY ("church_id", "to_fund_id") REFERENCES "funds"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- A transfer is one entry with an origin (fund_id, channel) and a destination:
-- a fund transfer has to_fund_id (another fund), a channel transfer has
-- to_channel (the other channel, same fund). Neither has a ministry, a line
-- item or the related-party mark. The new enum values cannot be used in the
-- same transaction that adds them, so the check compares the type as text.
-- The foreign key goes through (church_id, to_fund_id), like fund_id: RLS does
-- not filter foreign key checks, so the pair keeps a transfer from pointing to
-- a fund of another church. It is RESTRICT: a fund with entries is only deactivated.
-- ---------------------------------------------------------------------------

ALTER TABLE "entries" DROP CONSTRAINT "entries_expense_fields";

ALTER TABLE "entries" ADD CONSTRAINT "entries_type_fields" CHECK (
  ("type"::text = 'EXPENSE' AND "ministry_id" IS NOT NULL AND "to_fund_id" IS NULL AND "to_channel" IS NULL)
  OR ("type"::text = 'INCOME' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_fund_id" IS NULL AND "to_channel" IS NULL)
  OR ("type"::text = 'FUND_TRANSFER' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_fund_id" IS NOT NULL AND "to_fund_id" <> "fund_id" AND "to_channel" IS NULL)
  OR ("type"::text = 'CHANNEL_TRANSFER' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_channel" IS NOT NULL AND "to_channel" <> "channel" AND "to_fund_id" IS NULL)
);
