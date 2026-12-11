-- ---------------------------------------------------------------------------
-- Salidas (issue 170 of spec 168, ADR 0004): the movements of a set-aside
-- fund that live outside the book. A Salida takes money out of its fund with
-- a date, a concept and an amount, and nothing else: no account, ministry or
-- line item, and no reconciliation takes it, so the table has no column that
-- could tie it to one. It is corrected and deleted whenever the treasurer
-- wants; the audit log keeps the before and the after.
--
-- Only a set-aside fund has outflows: never the General (what leaves it is an
-- expense of the book) nor a retired one. A trigger checks it, as the fund's
-- kind lives in another table.
--
-- Forced RLS like every church table. The app role gets SELECT, INSERT,
-- UPDATE and DELETE from the default privileges. No data changes.
-- ---------------------------------------------------------------------------

BEGIN;

DO $$
BEGIN
  CREATE TYPE "FundEntryType" AS ENUM ('OUTFLOW');
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS "fund_entries" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "fund_id" UUID NOT NULL,
    "type" "FundEntryType" NOT NULL DEFAULT 'OUTFLOW',
    "date" DATE NOT NULL,
    "concept" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "recorded_by" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fund_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fund_entries_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "fund_entries_concept_present" CHECK (btrim("concept") <> ''),
    CONSTRAINT "fund_entries_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    -- With the church, so an outflow cannot point to a fund of another church.
    CONSTRAINT "fund_entries_church_id_fund_id_fkey" FOREIGN KEY ("church_id", "fund_id") REFERENCES "funds"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "fund_entries_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "fund_entries_church_id_id_key" ON "fund_entries"("church_id", "id");
CREATE INDEX IF NOT EXISTS "fund_entries_church_id_fund_id_idx" ON "fund_entries"("church_id", "fund_id");

ALTER TABLE "fund_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fund_entries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS church_isolation ON "fund_entries";
CREATE POLICY church_isolation ON "fund_entries"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

-- Only a set-aside fund has outflows: not the General, not a retired one.
CREATE OR REPLACE FUNCTION "fund_entry_of_set_aside_fund"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  fund_kind text;
BEGIN
  SELECT kind::text INTO fund_kind FROM "funds" WHERE id = NEW.fund_id AND church_id = NEW.church_id;
  IF fund_kind IS NULL OR fund_kind NOT IN ('REGULAR', 'TITHE_OF_TITHES') THEN
    RAISE EXCEPTION 'an outflow leaves a set-aside fund of the church' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS "fund_entry_of_set_aside_fund" ON "fund_entries";
CREATE TRIGGER "fund_entry_of_set_aside_fund"
  BEFORE INSERT OR UPDATE OF "fund_id", "church_id" ON "fund_entries"
  FOR EACH ROW EXECUTE FUNCTION "fund_entry_of_set_aside_fund"();

COMMIT;
