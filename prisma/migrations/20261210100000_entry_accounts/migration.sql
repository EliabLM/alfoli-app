-- ---------------------------------------------------------------------------
-- Each entry in its account (spec #155, issue #157). The channel stays while
-- the app moves to the accounts piece by piece, so the account of an entry is
-- the one of its channel: Efectivo for the cash, «Nequi del tesorero» (the
-- first account that is not Efectivo) for the transfers. A channel transfer
-- also gets its account of destination. The foreign keys go through
-- church_id, like the others: RLS does not filter foreign key checks. They are
-- RESTRICT: an account with entries is never deleted.
--
-- Plata real by account: the amounts and notes of cash and transfer of the
-- reconciliation are copied to a child table (reconciliation, account,
-- amount, note), frozen like its reconciliation once it is closed. The app
-- keeps writing both until it reads only the accounts.
--
-- Every entry already recorded, opening balance and reversal included, gets
-- the account of its channel; this is the only place that rewrites the
-- reconciled ones, and only that column: amounts, dates and funds stay.
-- Running it again changes nothing. FORCE applies RLS to the owner too, and
-- what is reconciled or closed is frozen by triggers: both are lifted only for
-- this data change, inside one transaction.
-- ---------------------------------------------------------------------------

BEGIN;

-- AlterTable
ALTER TABLE "entries" ADD COLUMN IF NOT EXISTS "account_id" UUID,
ADD COLUMN IF NOT EXISTS "to_account_id" UUID;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "entries_church_id_account_id_idx" ON "entries"("church_id", "account_id");
CREATE INDEX IF NOT EXISTS "entries_church_id_to_account_id_idx" ON "entries"("church_id", "to_account_id");

-- AddForeignKey
ALTER TABLE "entries" DROP CONSTRAINT IF EXISTS "entries_church_id_account_id_fkey";
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_account_id_fkey" FOREIGN KEY ("church_id", "account_id") REFERENCES "money_accounts"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "entries" DROP CONSTRAINT IF EXISTS "entries_church_id_to_account_id_fkey";
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_to_account_id_fkey" FOREIGN KEY ("church_id", "to_account_id") REFERENCES "money_accounts"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "reconciliation_real_money" (
    "church_id" UUID NOT NULL,
    "reconciliation_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "note" TEXT,

    CONSTRAINT "reconciliation_real_money_pkey" PRIMARY KEY ("reconciliation_id", "account_id"),
    CONSTRAINT "reconciliation_real_money_church_id_reconciliation_id_fkey" FOREIGN KEY ("church_id", "reconciliation_id") REFERENCES "reconciliations"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "reconciliation_real_money_church_id_account_id_fkey" FOREIGN KEY ("church_id", "account_id") REFERENCES "money_accounts"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    -- Real money is never negative; a row exists only once its amount is noted.
    CONSTRAINT "reconciliation_real_money_amount" CHECK ("amount" >= 0)
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "reconciliation_real_money_church_id_account_id_idx" ON "reconciliation_real_money"("church_id", "account_id");

ALTER TABLE "reconciliation_real_money" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reconciliation_real_money" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS church_isolation ON "reconciliation_real_money";
CREATE POLICY church_isolation ON "reconciliation_real_money"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

-- The real money of a closed reconciliation does not change, like its attendees.
CREATE OR REPLACE FUNCTION "closed_reconciliation_real_money_is_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND NOT "reconciliation_is_open"(OLD.reconciliation_id) THEN
    RAISE EXCEPTION 'reconciliation % is closed: its real money does not change', OLD.reconciliation_id USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NOT "reconciliation_is_open"(NEW.reconciliation_id) THEN
    RAISE EXCEPTION 'real money is noted only in an open reconciliation' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE TRIGGER "reconciliation_real_money_closed_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "reconciliation_real_money"
  FOR EACH ROW EXECUTE FUNCTION "closed_reconciliation_real_money_is_frozen"();

-- ---------------------------------------------------------------------------
-- While both live, the account of an entry is the one of its channel, even if
-- the service is skipped: an entry written without it gets it, and one whose
-- account does not match its channel is refused. Efectivo is the account of
-- kind CASH; a transfer goes to the first account that is not Efectivo (there
-- is only «Nequi del tesorero» until the catalog of accounts arrives). It goes
-- with the channel, when the channel is removed (issue #161).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "channel_account"(church uuid, channel "Channel") RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT a.id FROM "money_accounts" a
  WHERE a.church_id = $1 AND (a.kind = 'CASH') = ($2 = 'CASH')
  ORDER BY a.created_at, a.id
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION "account_suits_channel"(account uuid, channel "Channel") RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM "money_accounts" a WHERE a.id = $1 AND (a.kind = 'CASH') = ($2 = 'CASH'))
$$;

CREATE OR REPLACE FUNCTION "entry_account_follows_channel"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.account_id := COALESCE(NEW.account_id, "channel_account"(NEW.church_id, NEW.channel));
    IF NEW.to_channel IS NOT NULL THEN
      NEW.to_account_id := COALESCE(NEW.to_account_id, "channel_account"(NEW.church_id, NEW.to_channel));
    END IF;
  END IF;
  -- No account found (a church that is not the one in context): RLS or NOT NULL refuse it.
  IF (NEW.account_id IS NOT NULL AND NOT "account_suits_channel"(NEW.account_id, NEW.channel))
     OR (NEW.to_account_id IS NOT NULL AND NOT "account_suits_channel"(NEW.to_account_id, NEW.to_channel)) THEN
    RAISE EXCEPTION 'entry %: its account does not match its channel', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

-- Named so it runs before the other row triggers of the entries (they fire by name).
CREATE OR REPLACE TRIGGER "entries_account_follows_channel" BEFORE INSERT OR UPDATE ON "entries"
  FOR EACH ROW EXECUTE FUNCTION "entry_account_follows_channel"();

-- A reversal copies the accounts of its original too (the rest as in 20261209100000_anonymous_tithe).
CREATE OR REPLACE FUNCTION "reversal_matches_original"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  original "entries"%ROWTYPE;
BEGIN
  SELECT * INTO original FROM "entries" WHERE id = NEW.reverses_id AND church_id = NEW.church_id;
  IF NOT FOUND OR original.reconciliation_id IS NULL OR original.reverses_id IS NOT NULL THEN
    RAISE EXCEPTION 'a reversal needs a reconciled entry of the church that is not a reversal' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.amount, NEW.fund_id, NEW.channel, NEW.to_fund_id, NEW.to_channel, NEW.account_id, NEW.to_account_id, NEW.member_id, NEW.anonymous, NEW.ministry_id, NEW.line_item_id, NEW.related_party)
     IS DISTINCT FROM
     (original.amount, original.fund_id, original.channel, original.to_fund_id, original.to_channel, original.account_id, original.to_account_id, original.member_id, original.anonymous, original.ministry_id, original.line_item_id, original.related_party)
  THEN
    RAISE EXCEPTION 'a reversal is the inverse of its original: the same money' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

-- One opening balance per fund and account, as there is one per fund and channel.
CREATE UNIQUE INDEX IF NOT EXISTS "entries_one_opening_balance_per_account" ON "entries"("church_id", "fund_id", "account_id")
  WHERE "type" = 'OPENING_BALANCE';

-- ---------------------------------------------------------------------------
-- The data already there. Only the new columns and the new table are written.
-- ---------------------------------------------------------------------------

ALTER TABLE "entries" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "money_accounts" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "reconciliations" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "reconciliation_real_money" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "entries" DISABLE TRIGGER "entries_reconciled_frozen";
ALTER TABLE "entries" DISABLE TRIGGER "entries_reversal_matches_original";
ALTER TABLE "entries" DISABLE TRIGGER "entries_opening_balance";
ALTER TABLE "entries" DISABLE TRIGGER "entries_account_follows_channel";
ALTER TABLE "reconciliation_real_money" DISABLE TRIGGER "reconciliation_real_money_closed_frozen";

UPDATE "entries" SET "account_id" = "channel_account"("church_id", "channel")
WHERE "account_id" IS NULL;

UPDATE "entries" SET "to_account_id" = "channel_account"("church_id", "to_channel")
WHERE "to_channel" IS NOT NULL AND "to_account_id" IS NULL;

INSERT INTO "reconciliation_real_money" ("church_id", "reconciliation_id", "account_id", "amount", "note")
SELECT "church_id", "id", "channel_account"("church_id", 'CASH'), "real_cash", "cash_note"
FROM "reconciliations" WHERE "real_cash" IS NOT NULL
UNION ALL
SELECT "church_id", "id", "channel_account"("church_id", 'TRANSFER'), "real_transfer", "transfer_note"
FROM "reconciliations" WHERE "real_transfer" IS NOT NULL
ON CONFLICT DO NOTHING;

ALTER TABLE "reconciliation_real_money" ENABLE TRIGGER "reconciliation_real_money_closed_frozen";
ALTER TABLE "entries" ENABLE TRIGGER "entries_account_follows_channel";
ALTER TABLE "entries" ENABLE TRIGGER "entries_opening_balance";
ALTER TABLE "entries" ENABLE TRIGGER "entries_reversal_matches_original";
ALTER TABLE "entries" ENABLE TRIGGER "entries_reconciled_frozen";
ALTER TABLE "reconciliation_real_money" FORCE ROW LEVEL SECURITY;
ALTER TABLE "reconciliations" FORCE ROW LEVEL SECURITY;
ALTER TABLE "money_accounts" FORCE ROW LEVEL SECURITY;
ALTER TABLE "entries" FORCE ROW LEVEL SECURITY;

-- Every entry has its account, and only a channel transfer has one of destination, another one.
ALTER TABLE "entries" ALTER COLUMN "account_id" SET NOT NULL;

ALTER TABLE "entries" DROP CONSTRAINT IF EXISTS "entries_to_account";
ALTER TABLE "entries" ADD CONSTRAINT "entries_to_account" CHECK (
  ("to_account_id" IS NULL) = ("to_channel" IS NULL)
  AND ("to_account_id" IS NULL OR "to_account_id" <> "account_id")
);

COMMIT;
