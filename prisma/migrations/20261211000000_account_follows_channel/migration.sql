-- ---------------------------------------------------------------------------
-- The book by account (spec #155, issue #158).
--
-- A transfer between accounts may join two digital accounts, both of the
-- channel Transferencia: what must differ is the account, not the channel.
-- ---------------------------------------------------------------------------

ALTER TABLE "entries" DROP CONSTRAINT IF EXISTS "entries_type_fields";

ALTER TABLE "entries" ADD CONSTRAINT "entries_type_fields" CHECK (
  ("type"::text = 'EXPENSE' AND "ministry_id" IS NOT NULL AND "to_fund_id" IS NULL AND "to_channel" IS NULL)
  OR ("type"::text IN ('INCOME', 'OPENING_BALANCE') AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_fund_id" IS NULL AND "to_channel" IS NULL)
  OR ("type"::text = 'FUND_TRANSFER' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_fund_id" IS NOT NULL AND "to_fund_id" <> "fund_id" AND "to_channel" IS NULL)
  OR ("type"::text = 'CHANNEL_TRANSFER' AND "ministry_id" IS NULL AND "line_item_id" IS NULL AND NOT "related_party"
      AND "to_channel" IS NOT NULL AND "to_account_id" IS NOT NULL AND "to_account_id" <> "account_id" AND "to_fund_id" IS NULL)
  OR "type"::text = 'REVERSAL'
);

-- ---------------------------------------------------------------------------
-- The account follows its channel on an update too.
-- While both live, a writer that changes only the channel of an entry (or the
-- channel of destination of a transfer between accounts) also moves it to the
-- account of that channel: Efectivo for the cash, the first account that is
-- not Efectivo for a transfer. A writer that changes the account with the
-- channel keeps the account it wrote, checked as always. It goes with the
-- channel, when the channel is removed (issue #161). Running it again changes
-- nothing.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "entry_account_follows_channel"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.account_id := COALESCE(NEW.account_id, "channel_account"(NEW.church_id, NEW.channel));
    IF NEW.to_channel IS NOT NULL THEN
      NEW.to_account_id := COALESCE(NEW.to_account_id, "channel_account"(NEW.church_id, NEW.to_channel));
    END IF;
  ELSE
    IF NEW.channel IS DISTINCT FROM OLD.channel AND NEW.account_id IS NOT DISTINCT FROM OLD.account_id THEN
      NEW.account_id := "channel_account"(NEW.church_id, NEW.channel);
    END IF;
    IF NEW.to_channel IS DISTINCT FROM OLD.to_channel AND NEW.to_account_id IS NOT DISTINCT FROM OLD.to_account_id THEN
      NEW.to_account_id := CASE WHEN NEW.to_channel IS NULL THEN NULL ELSE "channel_account"(NEW.church_id, NEW.to_channel) END;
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
