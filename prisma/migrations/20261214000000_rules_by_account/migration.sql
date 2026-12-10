-- ---------------------------------------------------------------------------
-- The rules of the entries go by account (spec #155, issue #161). Every rule
-- that read the channel now reads the account, and the trigger that kept both
-- together goes. It deletes no data, and the app of before, which writes
-- channel and account together, keeps working: the columns are dropped apart,
-- in the next migration.
-- ---------------------------------------------------------------------------

BEGIN;

DROP TRIGGER IF EXISTS "entries_account_follows_channel" ON "entries";
DROP FUNCTION IF EXISTS "entry_account_follows_channel"();
DROP FUNCTION IF EXISTS "account_suits_channel"(uuid, "Channel");
DROP FUNCTION IF EXISTS "channel_account"(uuid, "Channel");

-- Only a transfer between accounts has an account of destination, another one.
-- The types are compared as enum values, not as text, so that the rule follows
-- the value when it is renamed.
ALTER TABLE "entries" DROP CONSTRAINT IF EXISTS "entries_type_fields";

ALTER TABLE "entries" ADD CONSTRAINT "entries_type_fields" CHECK (
  ("type" = 'EXPENSE' AND "ministry_id" IS NOT NULL AND "to_fund_id" IS NULL AND "to_account_id" IS NULL)
  OR ("type" IN ('INCOME', 'OPENING_BALANCE') AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_fund_id" IS NULL AND "to_account_id" IS NULL)
  OR ("type" = 'FUND_TRANSFER' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_fund_id" IS NOT NULL AND "to_fund_id" <> "fund_id" AND "to_account_id" IS NULL)
  OR ("type" = 'CHANNEL_TRANSFER' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_account_id" IS NOT NULL AND "to_fund_id" IS NULL)
  OR "type" = 'REVERSAL'
);

-- Origin and destination differ, in a reversal too.
ALTER TABLE "entries" DROP CONSTRAINT IF EXISTS "entries_to_account";
ALTER TABLE "entries" ADD CONSTRAINT "entries_to_account" CHECK (
  "to_account_id" IS NULL OR "to_account_id" <> "account_id"
);

-- What the count records: loose cash is an income without a member, and a
-- transfer of the count is an income. In which kind of account each one is
-- cannot be said by a CHECK, which sees one row: a trigger says it.
ALTER TABLE "entries" DROP CONSTRAINT IF EXISTS "entries_loose_cash_fields";
ALTER TABLE "entries" ADD CONSTRAINT "entries_loose_cash_fields" CHECK (
  "loose_cash_of_id" IS NULL OR ("type" = 'INCOME' AND "member_id" IS NULL)
);
ALTER TABLE "entries" DROP CONSTRAINT IF EXISTS "entries_counted_transfer_fields";
ALTER TABLE "entries" ADD CONSTRAINT "entries_counted_transfer_fields" CHECK (
  "counted_transfer_of_id" IS NULL OR "type" = 'INCOME'
);

CREATE OR REPLACE FUNCTION "counted_income_is_in_its_account"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  account_kind "MoneyAccountKind";
BEGIN
  -- Not found (an account of another church): the foreign key refuses it.
  SELECT kind INTO account_kind FROM "money_accounts" WHERE id = NEW.account_id AND church_id = NEW.church_id;
  IF NEW.loose_cash_of_id IS NOT NULL AND account_kind <> 'CASH' THEN
    RAISE EXCEPTION 'entry %: loose cash is in the account Efectivo', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.counted_transfer_of_id IS NOT NULL AND account_kind = 'CASH' THEN
    RAISE EXCEPTION 'entry %: a transfer of the count is in a digital account', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE TRIGGER "entries_counted_income_account" BEFORE INSERT OR UPDATE ON "entries"
  FOR EACH ROW WHEN (NEW.loose_cash_of_id IS NOT NULL OR NEW.counted_transfer_of_id IS NOT NULL)
  EXECUTE FUNCTION "counted_income_is_in_its_account"();

-- A reversal copies its original: the same money, in the same accounts.
CREATE OR REPLACE FUNCTION "reversal_matches_original"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  original "entries"%ROWTYPE;
BEGIN
  SELECT * INTO original FROM "entries" WHERE id = NEW.reverses_id AND church_id = NEW.church_id;
  IF NOT FOUND OR original.reconciliation_id IS NULL OR original.reverses_id IS NOT NULL THEN
    RAISE EXCEPTION 'a reversal needs a reconciled entry of the church that is not a reversal' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.amount, NEW.fund_id, NEW.to_fund_id, NEW.account_id, NEW.to_account_id, NEW.member_id, NEW.anonymous, NEW.ministry_id, NEW.line_item_id, NEW.related_party)
     IS DISTINCT FROM
     (original.amount, original.fund_id, original.to_fund_id, original.account_id, original.to_account_id, original.member_id, original.anonymous, original.ministry_id, original.line_item_id, original.related_party)
  THEN
    RAISE EXCEPTION 'a reversal is the inverse of its original: the same money' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

COMMIT;
