-- ---------------------------------------------------------------------------
-- The account Efectivo is never deactivated (spec #155, issue #160): the cash
-- always needs somewhere to be recorded. The domain refuses it with a message;
-- this holds it even if the service is skipped. Nothing could deactivate an
-- account before the catalog, so every church already complies. Running it
-- again changes nothing.
-- ---------------------------------------------------------------------------

ALTER TABLE "money_accounts" DROP CONSTRAINT IF EXISTS "money_accounts_cash_stays_active";
ALTER TABLE "money_accounts" ADD CONSTRAINT "money_accounts_cash_stays_active" CHECK ("kind" <> 'CASH' OR "active");
