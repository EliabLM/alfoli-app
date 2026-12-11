-- ---------------------------------------------------------------------------
-- Issue #163: each line item (rubro) is a payment, with its default ministry,
-- or a transfer to a fund. It deletes nothing and writes no entry. In each
-- church
--   the line items there become payments of Administración;
--   the three fixed ones are added: «Diezmo de diezmos» (a transfer to that
--     fund), «Nómina» and «Otros gastos» (payments of Administración). A line
--     item the church already had with one of those names, whatever its
--     capitals or accents, becomes the fixed one, active again. Except a
--     «Diezmo de diezmos» with expenses: it stays a payment, and the fixed one
--     is added apart as «Diezmo de diezmos (traslado)».
-- ---------------------------------------------------------------------------

BEGIN;

CREATE TYPE "LineItemKind" AS ENUM ('REGULAR', 'TITHE_OF_TITHES', 'PAYROLL', 'OTHER_EXPENSES');
CREATE TYPE "LineItemType" AS ENUM ('PAYMENT', 'TRANSFER');

ALTER TABLE "line_items"
  ADD COLUMN "kind" "LineItemKind" NOT NULL DEFAULT 'REGULAR',
  ADD COLUMN "type" "LineItemType" NOT NULL DEFAULT 'PAYMENT',
  ADD COLUMN "ministry_id" UUID,
  ADD COLUMN "to_fund_id" UUID;

-- FORCE applies RLS to the owner too: lifted so the migration sees every church.
ALTER TABLE "churches" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "funds" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "ministries" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "line_items" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "entries" NO FORCE ROW LEVEL SECURITY;

UPDATE "line_items" l SET "ministry_id" = m."id"
FROM "ministries" m
WHERE m."church_id" = l."church_id" AND m."kind" = 'ADMINISTRATION';

-- The fixed ones, with the name to look for without accents.
CREATE TEMPORARY TABLE "fixed_line_items" ("kind" "LineItemKind", "name" TEXT, "plain" TEXT) ON COMMIT DROP;
INSERT INTO "fixed_line_items" VALUES
  ('TITHE_OF_TITHES', 'Diezmo de diezmos', 'diezmo de diezmos'),
  ('PAYROLL', 'Nómina', 'nomina'),
  ('OTHER_EXPENSES', 'Otros gastos', 'otros gastos');

-- The one each church already had: of two that differ by an accent, the one
-- written as the fixed one. One with expenses never becomes a transfer.
UPDATE "line_items" l SET "kind" = found."kind", "active" = true
FROM (
  SELECT DISTINCT ON (i."church_id", f."kind") i."id", f."kind"
  FROM "line_items" i
  JOIN "fixed_line_items" f ON translate(lower(i."name"), 'áéíóúÁÉÍÓÚ', 'aeiouaeiou') = f."plain"
  WHERE f."kind" <> 'TITHE_OF_TITHES'
    OR NOT EXISTS (SELECT 1 FROM "entries" e WHERE e."church_id" = i."church_id" AND e."line_item_id" = i."id")
  ORDER BY i."church_id", f."kind", (lower(i."name") = lower(f."name")) DESC, i."created_at", i."id"
) found
WHERE l."id" = found."id";

-- With the first of its names that the church has free.
INSERT INTO "line_items" ("id", "church_id", "name", "kind", "ministry_id")
SELECT gen_random_uuid(), c."id", free."name", f."kind", m."id"
FROM "churches" c
CROSS JOIN "fixed_line_items" f
JOIN "ministries" m ON m."church_id" = c."id" AND m."kind" = 'ADMINISTRATION'
CROSS JOIN LATERAL (
  SELECT n."name"
  FROM (
    SELECT s AS "position",
      f."name" || CASE s WHEN 0 THEN '' WHEN 1 THEN ' (traslado)' ELSE ' (traslado ' || s || ')' END AS "name"
    FROM generate_series(0, 100) s
  ) n
  WHERE NOT EXISTS (SELECT 1 FROM "line_items" l WHERE l."church_id" = c."id" AND lower(l."name") = lower(n."name"))
  ORDER BY n."position"
  LIMIT 1
) free
WHERE NOT EXISTS (SELECT 1 FROM "line_items" l WHERE l."church_id" = c."id" AND l."kind" = f."kind");

UPDATE "line_items" l SET "type" = 'TRANSFER', "ministry_id" = NULL, "to_fund_id" = g."id"
FROM "funds" g
WHERE l."kind" = 'TITHE_OF_TITHES' AND g."church_id" = l."church_id" AND g."kind" = 'TITHE_OF_TITHES';

ALTER TABLE "line_items"
  ADD CONSTRAINT "line_items_target" CHECK (
    ("type" = 'PAYMENT' AND "ministry_id" IS NOT NULL AND "to_fund_id" IS NULL)
    OR ("type" = 'TRANSFER' AND "to_fund_id" IS NOT NULL AND "ministry_id" IS NULL)
  ),
  -- A fixed one is never deactivated, and its type never changes.
  ADD CONSTRAINT "line_items_fixed" CHECK (
    "kind" = 'REGULAR'
    OR ("active" AND "type" = (CASE "kind" WHEN 'TITHE_OF_TITHES' THEN 'TRANSFER' ELSE 'PAYMENT' END)::"LineItemType")
  ),
  ADD CONSTRAINT "line_items_church_id_ministry_id_fkey" FOREIGN KEY ("church_id", "ministry_id")
    REFERENCES "ministries"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "line_items_church_id_to_fund_id_fkey" FOREIGN KEY ("church_id", "to_fund_id")
    REFERENCES "funds"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE UNIQUE INDEX "line_items_one_fixed_per_church" ON "line_items"("church_id", "kind") WHERE "kind" <> 'REGULAR';
CREATE INDEX "line_items_church_id_ministry_id_idx" ON "line_items"("church_id", "ministry_id");
CREATE INDEX "line_items_church_id_to_fund_id_idx" ON "line_items"("church_id", "to_fund_id");

ALTER TABLE "entries" FORCE ROW LEVEL SECURITY;
ALTER TABLE "line_items" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ministries" FORCE ROW LEVEL SECURITY;
ALTER TABLE "funds" FORCE ROW LEVEL SECURITY;
ALTER TABLE "churches" FORCE ROW LEVEL SECURITY;

-- A payment that says no ministry is of Administración: the app of before,
-- which only sends the name, keeps creating line items while this one starts.
CREATE FUNCTION "line_item_default_ministry"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT "id" INTO NEW.ministry_id FROM "ministries" WHERE "church_id" = NEW.church_id AND "kind" = 'ADMINISTRATION';
  RETURN NEW;
END
$$;

CREATE TRIGGER "line_items_default_ministry" BEFORE INSERT ON "line_items"
  FOR EACH ROW WHEN (NEW.type = 'PAYMENT' AND NEW.ministry_id IS NULL) EXECUTE FUNCTION "line_item_default_ministry"();

COMMIT;
