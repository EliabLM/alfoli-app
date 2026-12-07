-- ---------------------------------------------------------------------------
-- Saldos iniciales (spec #1, stories 19 to 21): the money the book starts with
-- enters as entries of type OPENING_BALANCE inside the first reconciliation of
-- the church, marked as opening. Both tables keep their forced RLS, and the
-- triggers that freeze what is reconciled cover them like any other row.
-- ---------------------------------------------------------------------------

-- AlterTable
ALTER TABLE "reconciliations" ADD COLUMN "opening" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "reconciliations_one_opening_per_church" ON "reconciliations"("church_id") WHERE "opening";

-- An opening balance is money in a fund and a channel, nothing else.
ALTER TABLE "entries" DROP CONSTRAINT "entries_type_fields";

ALTER TABLE "entries" ADD CONSTRAINT "entries_type_fields" CHECK (
  ("type"::text = 'EXPENSE' AND "ministry_id" IS NOT NULL AND "to_fund_id" IS NULL AND "to_channel" IS NULL)
  OR ("type"::text IN ('INCOME', 'OPENING_BALANCE') AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_fund_id" IS NULL AND "to_channel" IS NULL)
  OR ("type"::text = 'FUND_TRANSFER' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_fund_id" IS NOT NULL AND "to_fund_id" <> "fund_id" AND "to_channel" IS NULL)
  OR ("type"::text = 'CHANNEL_TRANSFER' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_channel" IS NOT NULL AND "to_channel" <> "channel" AND "to_fund_id" IS NULL)
  OR "type"::text = 'REVERSAL'
);

-- One balance per fund and channel, even if two requests save at once.
CREATE UNIQUE INDEX "entries_one_opening_balance" ON "entries"("church_id", "fund_id", "channel")
  WHERE "type" = 'OPENING_BALANCE';

-- ---------------------------------------------------------------------------
-- Even if the service is skipped: the opening reconciliation is the first of
-- the church, and an opening balance is written or taken only while it is open.
-- After it closes, the starting point of the book does not change.
-- ---------------------------------------------------------------------------

CREATE FUNCTION "opening_reconciliation_is_first"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.opening IS DISTINCT FROM OLD.opening THEN
      RAISE EXCEPTION 'reconciliation %: whether it is the opening one does not change', OLD.id USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.opening AND EXISTS (SELECT 1 FROM "reconciliations" WHERE church_id = NEW.church_id) THEN
    RAISE EXCEPTION 'the opening one is the first reconciliation of the church' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "reconciliations_opening_first" BEFORE INSERT OR UPDATE ON "reconciliations"
  FOR EACH ROW EXECUTE FUNCTION "opening_reconciliation_is_first"();

CREATE FUNCTION "opening_balance_needs_opening_reconciliation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "reconciliations"
    WHERE church_id = NEW.church_id AND opening AND status = 'OPEN'
      AND (NEW.reconciliation_id IS NULL OR id = NEW.reconciliation_id)
  ) THEN
    RAISE EXCEPTION 'an opening balance needs the opening reconciliation open' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "entries_opening_balance" BEFORE INSERT OR UPDATE ON "entries"
  FOR EACH ROW WHEN (NEW.type = 'OPENING_BALANCE') EXECUTE FUNCTION "opening_balance_needs_opening_reconciliation"();
