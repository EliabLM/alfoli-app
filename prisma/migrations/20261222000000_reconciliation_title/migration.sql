-- ---------------------------------------------------------------------------
-- The reconciliation keeps its title (issue 331, spec 330, ADR 0065). It only
-- adds the column and fills it in every row: "Saldos iniciales" in the opening
-- one and "Quincena del 15-dic-2026" in the others, from its fortnight, which
-- stays. reconciliation_title writes it as proposedTitle does in the domain; an
-- integration test compares both.
--
-- FORCE applies RLS to the owner too, and a closed reconciliation is frozen by
-- a trigger: both are lifted only for this change, in one transaction.
--
-- The previous version of the app, which can still be serving after this runs,
-- opens a reconciliation without a title: the trigger names it, so the column
-- can be required from now on. Running it again changes nothing.
-- ---------------------------------------------------------------------------

BEGIN;

ALTER TABLE "reconciliations" ADD COLUMN IF NOT EXISTS "title" TEXT;

CREATE OR REPLACE FUNCTION "reconciliation_title"(opening boolean, fortnight date) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN opening THEN 'Saldos iniciales'
    ELSE format(
      'Quincena del %s-%s-%s',
      extract(day FROM fortnight),
      (ARRAY['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'])[extract(month FROM fortnight)::int],
      extract(year FROM fortnight)
    )
  END
$$;

ALTER TABLE "reconciliations" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "reconciliations" DISABLE TRIGGER "reconciliations_closed_frozen";

UPDATE "reconciliations" SET "title" = "reconciliation_title"("opening", "fortnight") WHERE "title" IS NULL;

ALTER TABLE "reconciliations" ENABLE TRIGGER "reconciliations_closed_frozen";
ALTER TABLE "reconciliations" FORCE ROW LEVEL SECURITY;

ALTER TABLE "reconciliations" ALTER COLUMN "title" SET NOT NULL;

CREATE OR REPLACE FUNCTION "fill_reconciliation_title"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.title := "reconciliation_title"(NEW.opening, NEW.fortnight);
  RETURN NEW;
END
$$;

CREATE OR REPLACE TRIGGER "reconciliations_title" BEFORE INSERT ON "reconciliations"
  FOR EACH ROW WHEN (NEW.title IS NULL) EXECUTE FUNCTION "fill_reconciliation_title"();

COMMIT;
