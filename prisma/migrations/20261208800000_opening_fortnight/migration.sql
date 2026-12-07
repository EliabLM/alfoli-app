-- ---------------------------------------------------------------------------
-- The opening reconciliation is named after the date of its balances (issue
-- #76). The ones already closed took the fortnight of the day they were loaded:
-- only that column changes, to the last 15th or end of month passed on the date
-- of their balances (the latest, if they differ). One without balances, or
-- still open (it is named when it closes), stays. Running it again changes
-- nothing. FORCE applies RLS to the owner too, and a closed reconciliation is
-- frozen by a trigger: both are lifted only for this change, in one transaction.
-- ---------------------------------------------------------------------------

BEGIN;

ALTER TABLE "reconciliations" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "entries" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "reconciliations" DISABLE TRIGGER "reconciliations_closed_frozen";

UPDATE "reconciliations" r SET "fortnight" = named."fortnight"
FROM (
  SELECT "church_id",
    CASE
      WHEN extract(day FROM max("date")) > 15 THEN date_trunc('month', max("date"))::date + 14
      ELSE date_trunc('month', max("date"))::date - 1
    END AS "fortnight"
  FROM "entries"
  WHERE "type" = 'OPENING_BALANCE'
  GROUP BY "church_id"
) named
WHERE r."church_id" = named."church_id"
  AND r."opening"
  AND r."status" = 'CLOSED'
  AND r."fortnight" <> named."fortnight";

ALTER TABLE "reconciliations" ENABLE TRIGGER "reconciliations_closed_frozen";
ALTER TABLE "entries" FORCE ROW LEVEL SECURITY;
ALTER TABLE "reconciliations" FORCE ROW LEVEL SECURITY;

COMMIT;
