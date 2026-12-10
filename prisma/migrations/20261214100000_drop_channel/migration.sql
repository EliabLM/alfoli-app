-- ---------------------------------------------------------------------------
-- DESTRUCTIVE (spec #155, issue #161): drops the channel. It deletes
--   entries.channel, entries.to_channel and the type Channel
--   reconciliations.real_cash, cash_note, real_transfer, transfer_note
-- Their data has been in the accounts since 20261210100000_entry_accounts:
-- entries.account_id and to_account_id, and reconciliation_real_money.
--
-- Before deleting, it checks that nothing is only in those columns: every
-- entry has its account (and its account of destination), and every real money
-- noted is in its account, with the same amount and note. If not, it fails and
-- the transaction leaves everything as it was.
--
-- The transfer between accounts also takes its name here: the app of before
-- does not know the new one.
-- ---------------------------------------------------------------------------

BEGIN;

-- FORCE applies RLS to the owner too: lifted so the check sees every church.
ALTER TABLE "entries" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "money_accounts" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "reconciliations" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "reconciliation_real_money" NO FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  missing integer;
BEGIN
  SELECT count(*) INTO missing FROM "entries"
  WHERE "account_id" IS NULL OR ("to_channel" IS NOT NULL AND "to_account_id" IS NULL);
  IF missing > 0 THEN
    RAISE EXCEPTION 'the channel is not dropped: % entries without their account', missing;
  END IF;

  -- The cash is the real money of Efectivo; the transfers, that of the first
  -- account that is not Efectivo («Nequi del tesorero»).
  WITH noted AS (
    SELECT id, church_id, true AS cash, "real_cash" AS amount, "cash_note" AS note
    FROM "reconciliations" WHERE "real_cash" IS NOT NULL
    UNION ALL
    SELECT id, church_id, false, "real_transfer", "transfer_note"
    FROM "reconciliations" WHERE "real_transfer" IS NOT NULL
  )
  SELECT count(*) INTO missing FROM noted n
  WHERE NOT EXISTS (
    SELECT 1 FROM "reconciliation_real_money" m
    WHERE m.reconciliation_id = n.id
      AND m.account_id = (
        SELECT a.id FROM "money_accounts" a
        WHERE a.church_id = n.church_id AND (a.kind = 'CASH') = n.cash
        ORDER BY a.created_at, a.id
        LIMIT 1
      )
      AND m.amount = n.amount
      AND m.note IS NOT DISTINCT FROM n.note
  );
  IF missing > 0 THEN
    RAISE EXCEPTION 'the channel is not dropped: % amounts of real money without their account', missing;
  END IF;
END
$$;

ALTER TABLE "reconciliation_real_money" FORCE ROW LEVEL SECURITY;
ALTER TABLE "reconciliations" FORCE ROW LEVEL SECURITY;
ALTER TABLE "money_accounts" FORCE ROW LEVEL SECURITY;
ALTER TABLE "entries" FORCE ROW LEVEL SECURITY;

ALTER TYPE "EntryType" RENAME VALUE 'CHANNEL_TRANSFER' TO 'ACCOUNT_TRANSFER';

ALTER TABLE "entries"
  DROP COLUMN "channel",
  DROP COLUMN "to_channel";

ALTER TABLE "reconciliations"
  DROP CONSTRAINT IF EXISTS "reconciliations_real_money",
  DROP COLUMN "real_cash",
  DROP COLUMN "cash_note",
  DROP COLUMN "real_transfer",
  DROP COLUMN "transfer_note";

DROP TYPE "Channel";

COMMIT;
