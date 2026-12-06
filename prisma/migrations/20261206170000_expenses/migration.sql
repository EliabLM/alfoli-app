-- AlterEnum
ALTER TYPE "EntryType" ADD VALUE 'EXPENSE';

-- AlterTable
ALTER TABLE "entries" ADD COLUMN "ministry_id" UUID,
ADD COLUMN "line_item_id" UUID,
ADD COLUMN "related_party" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "ministries_church_id_id_key" ON "ministries"("church_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "line_items_church_id_id_key" ON "line_items"("church_id", "id");

-- CreateIndex
CREATE INDEX "entries_church_id_ministry_id_idx" ON "entries"("church_id", "ministry_id");

-- CreateIndex
CREATE INDEX "entries_church_id_related_party_idx" ON "entries"("church_id", "related_party");

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_ministry_id_fkey" FOREIGN KEY ("church_id", "ministry_id") REFERENCES "ministries"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_line_item_id_fkey" FOREIGN KEY ("church_id", "line_item_id") REFERENCES "line_items"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- An expense always has a ministry; an income has neither ministry, line item
-- nor related-party mark. The new enum value cannot be used in the same
-- transaction that adds it, so the check compares the type as text.
-- The foreign keys go through (church_id, id): RLS does not filter foreign key
-- checks, so the pair keeps an entry from pointing to a ministry or a line
-- item of another church. They are RESTRICT: one with expenses is only
-- deactivated.
-- ---------------------------------------------------------------------------

ALTER TABLE "entries" ADD CONSTRAINT "entries_expense_fields" CHECK (
  ("type"::text = 'EXPENSE' AND "ministry_id" IS NOT NULL)
  OR ("type"::text = 'INCOME' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party")
);
