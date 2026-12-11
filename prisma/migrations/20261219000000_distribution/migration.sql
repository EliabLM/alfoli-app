-- ---------------------------------------------------------------------------
-- Reparto (issue 164 of spec 156): the distribution the meeting decides with
-- the money of the fund General, kept with its reconciliation while it is
-- open. Each line has its line item, its concept, its ministry (only a
-- payment) and its place in the list; each part of a line, an account and an
-- amount. Here a line has one part: dividing it (issue 166) only adds rows.
-- Nothing goes to the book until the reconciliation closes (issue 165).
--
-- The lines and parts of a closed reconciliation are frozen, like its real
-- money: they are the template of the next one. A reconciliation remembers
-- whether its distribution was saved, so the template is offered only until
-- then.
--
-- Forced RLS like every church table. The app role gets SELECT, INSERT,
-- UPDATE and DELETE from the default privileges. No data changes.
-- ---------------------------------------------------------------------------

BEGIN;

ALTER TABLE "reconciliations" ADD COLUMN IF NOT EXISTS "distribution_saved" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "distribution_lines" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "reconciliation_id" UUID NOT NULL,
    "line_item_id" UUID NOT NULL,
    "concept" TEXT NOT NULL DEFAULT '',
    "ministry_id" UUID,
    "position" INTEGER NOT NULL,

    CONSTRAINT "distribution_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "distribution_lines_position" CHECK ("position" >= 0),
    CONSTRAINT "distribution_lines_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    -- With the church, so a line cannot point to something of another church.
    CONSTRAINT "distribution_lines_church_id_reconciliation_id_fkey" FOREIGN KEY ("church_id", "reconciliation_id") REFERENCES "reconciliations"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "distribution_lines_church_id_line_item_id_fkey" FOREIGN KEY ("church_id", "line_item_id") REFERENCES "line_items"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "distribution_lines_church_id_ministry_id_fkey" FOREIGN KEY ("church_id", "ministry_id") REFERENCES "ministries"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "distribution_lines_church_id_id_key" ON "distribution_lines"("church_id", "id");
CREATE INDEX IF NOT EXISTS "distribution_lines_church_id_reconciliation_id_idx" ON "distribution_lines"("church_id", "reconciliation_id");
CREATE INDEX IF NOT EXISTS "distribution_lines_church_id_line_item_id_idx" ON "distribution_lines"("church_id", "line_item_id");
CREATE INDEX IF NOT EXISTS "distribution_lines_church_id_ministry_id_idx" ON "distribution_lines"("church_id", "ministry_id");

CREATE TABLE IF NOT EXISTS "distribution_parts" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "line_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "distribution_parts_pkey" PRIMARY KEY ("id"),
    -- A line in zero is kept: it creates nothing but stays in the template.
    CONSTRAINT "distribution_parts_amount" CHECK ("amount" >= 0),
    CONSTRAINT "distribution_parts_position" CHECK ("position" >= 0),
    CONSTRAINT "distribution_parts_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "distribution_parts_church_id_line_id_fkey" FOREIGN KEY ("church_id", "line_id") REFERENCES "distribution_lines"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "distribution_parts_church_id_account_id_fkey" FOREIGN KEY ("church_id", "account_id") REFERENCES "money_accounts"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- A line has one part per account.
CREATE UNIQUE INDEX IF NOT EXISTS "distribution_parts_line_id_account_id_key" ON "distribution_parts"("line_id", "account_id");
CREATE INDEX IF NOT EXISTS "distribution_parts_church_id_line_id_idx" ON "distribution_parts"("church_id", "line_id");
CREATE INDEX IF NOT EXISTS "distribution_parts_church_id_account_id_idx" ON "distribution_parts"("church_id", "account_id");

ALTER TABLE "distribution_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "distribution_lines" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS church_isolation ON "distribution_lines";
CREATE POLICY church_isolation ON "distribution_lines"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

ALTER TABLE "distribution_parts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "distribution_parts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS church_isolation ON "distribution_parts";
CREATE POLICY church_isolation ON "distribution_parts"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

-- The distribution of a closed reconciliation does not change, like its real money.
CREATE OR REPLACE FUNCTION "closed_reconciliation_distribution_line_is_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND NOT "reconciliation_is_open"(OLD.reconciliation_id) THEN
    RAISE EXCEPTION 'reconciliation % is closed: its distribution does not change', OLD.reconciliation_id USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NOT "reconciliation_is_open"(NEW.reconciliation_id) THEN
    RAISE EXCEPTION 'a distribution is kept only in an open reconciliation, not in a closed one' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS "distribution_lines_closed_frozen" ON "distribution_lines";
CREATE TRIGGER "distribution_lines_closed_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "distribution_lines"
  FOR EACH ROW EXECUTE FUNCTION "closed_reconciliation_distribution_line_is_frozen"();

-- A part follows its line: its reconciliation is the one of the line.
CREATE OR REPLACE FUNCTION "distribution_line_is_open"(line uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT "reconciliation_is_open"((SELECT reconciliation_id FROM "distribution_lines" WHERE id = line))
$$;

CREATE OR REPLACE FUNCTION "closed_reconciliation_distribution_part_is_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND NOT "distribution_line_is_open"(OLD.line_id) THEN
    RAISE EXCEPTION 'the line % is of a closed reconciliation: its distribution does not change', OLD.line_id USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NOT "distribution_line_is_open"(NEW.line_id) THEN
    RAISE EXCEPTION 'a distribution is kept only in an open reconciliation, not in a closed one' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS "distribution_parts_closed_frozen" ON "distribution_parts";
CREATE TRIGGER "distribution_parts_closed_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "distribution_parts"
  FOR EACH ROW EXECUTE FUNCTION "closed_reconciliation_distribution_part_is_frozen"();

COMMIT;
