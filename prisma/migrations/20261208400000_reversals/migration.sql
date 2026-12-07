-- ---------------------------------------------------------------------------
-- Anulación (spec #1, stories 37 and 38): a reconciled entry is undone by
-- another one that points to it and says why. The reversal copies the money of
-- the original (amount, fund, channel and the rest), so it adds up on its own,
-- and it is born pending like any entry. The new enum value cannot be used in
-- the same transaction that adds it, so the checks compare the type as text.
-- ---------------------------------------------------------------------------

-- AlterEnum
ALTER TYPE "EntryType" ADD VALUE 'REVERSAL';

-- AlterTable
ALTER TABLE "entries" ADD COLUMN "reverses_id" UUID,
ADD COLUMN "reversal_reason" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "entries_church_id_id_key" ON "entries"("church_id", "id");

-- CreateIndex: an entry is reversed once.
CREATE UNIQUE INDEX "entries_church_id_reverses_id_key" ON "entries"("church_id", "reverses_id");

-- AddForeignKey. Through church_id, like the others: RLS does not filter foreign key checks.
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_reverses_id_fkey" FOREIGN KEY ("church_id", "reverses_id") REFERENCES "entries"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "entries" ADD CONSTRAINT "entries_reversal_fields" CHECK (
  ("type"::text = 'REVERSAL' AND "reverses_id" IS NOT NULL AND "reversal_reason" IS NOT NULL AND btrim("reversal_reason") <> '')
  OR ("type"::text <> 'REVERSAL' AND "reverses_id" IS NULL AND "reversal_reason" IS NULL)
);

-- The columns of a reversal are those of its original: the trigger below checks them.
ALTER TABLE "entries" DROP CONSTRAINT "entries_type_fields";

ALTER TABLE "entries" ADD CONSTRAINT "entries_type_fields" CHECK (
  ("type"::text = 'EXPENSE' AND "ministry_id" IS NOT NULL AND "to_fund_id" IS NULL AND "to_channel" IS NULL)
  OR ("type"::text = 'INCOME' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_fund_id" IS NULL AND "to_channel" IS NULL)
  OR ("type"::text = 'FUND_TRANSFER' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_fund_id" IS NOT NULL AND "to_fund_id" <> "fund_id" AND "to_channel" IS NULL)
  OR ("type"::text = 'CHANNEL_TRANSFER' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_channel" IS NOT NULL AND "to_channel" <> "channel" AND "to_fund_id" IS NULL)
  OR "type"::text = 'REVERSAL'
);

ALTER TABLE "entries" DROP CONSTRAINT "entries_member_only_income";

ALTER TABLE "entries" ADD CONSTRAINT "entries_member_only_income" CHECK (
  "member_id" IS NULL OR "type"::text IN ('INCOME', 'REVERSAL')
);

-- ---------------------------------------------------------------------------
-- Even if the service is skipped, a reversal is the exact inverse of a
-- reconciled entry of the same church that is not itself a reversal.
-- ---------------------------------------------------------------------------

CREATE FUNCTION "reversal_matches_original"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  original "entries"%ROWTYPE;
BEGIN
  SELECT * INTO original FROM "entries" WHERE id = NEW.reverses_id AND church_id = NEW.church_id;
  IF NOT FOUND OR original.reconciliation_id IS NULL OR original.reverses_id IS NOT NULL THEN
    RAISE EXCEPTION 'a reversal needs a reconciled entry of the church that is not a reversal' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.amount, NEW.fund_id, NEW.channel, NEW.to_fund_id, NEW.to_channel, NEW.member_id, NEW.ministry_id, NEW.line_item_id, NEW.related_party)
     IS DISTINCT FROM
     (original.amount, original.fund_id, original.channel, original.to_fund_id, original.to_channel, original.member_id, original.ministry_id, original.line_item_id, original.related_party)
  THEN
    RAISE EXCEPTION 'a reversal is the inverse of its original: the same money' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "entries_reversal_matches_original" BEFORE INSERT OR UPDATE ON "entries"
  FOR EACH ROW WHEN (NEW.reverses_id IS NOT NULL) EXECUTE FUNCTION "reversal_matches_original"();
