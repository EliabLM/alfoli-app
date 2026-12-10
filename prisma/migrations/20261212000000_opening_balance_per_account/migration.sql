-- ---------------------------------------------------------------------------
-- Opening balances by account (spec #155, issue #159).
--
-- A fund may start with money in several digital accounts, all of the channel
-- Transferencia: there is one balance per fund and account, which
-- entries_one_opening_balance_per_account already keeps.
-- ---------------------------------------------------------------------------

DROP INDEX IF EXISTS "entries_one_opening_balance";
