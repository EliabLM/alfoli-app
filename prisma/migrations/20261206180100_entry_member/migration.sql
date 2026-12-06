-- ---------------------------------------------------------------------------
-- A tithe carries the member who gave it (stories 23 and 24). The member is
-- referenced together with the church, like the fund, so an entry cannot point
-- to a member of another church (RLS does not filter foreign key checks). It is
-- RESTRICT: a member with tithes is deactivated, never deleted.
-- ---------------------------------------------------------------------------

-- CreateIndex
CREATE UNIQUE INDEX "members_church_id_id_key" ON "members"("church_id", "id");

-- AlterTable
ALTER TABLE "entries" ADD COLUMN "member_id" UUID;

-- CreateIndex
CREATE INDEX "entries_church_id_member_id_idx" ON "entries"("church_id", "member_id");

-- AddForeignKey. MATCH SIMPLE: with no member the check is skipped.
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_member_id_fkey" FOREIGN KEY ("church_id", "member_id") REFERENCES "members"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- One fund of tithes and one of offerings per church, found by kind. The
-- churches that already exist get them: the fund that carries the usual name is
-- marked, and the missing ones are created. FORCE applies RLS to the owner too,
-- so it is lifted only for this data change.
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX "funds_one_tithes_per_church" ON "funds"("church_id") WHERE "kind" = 'TITHES';
CREATE UNIQUE INDEX "funds_one_offerings_per_church" ON "funds"("church_id") WHERE "kind" = 'OFFERINGS';

ALTER TABLE "churches" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "funds" NO FORCE ROW LEVEL SECURITY;

UPDATE "funds" SET "kind" = 'TITHES' WHERE trim(lower("name")) IN ('diezmo', 'diezmos') AND "kind" = 'REGULAR';
UPDATE "funds" SET "kind" = 'OFFERINGS' WHERE trim(lower("name")) IN ('ofrenda', 'ofrendas') AND "kind" = 'REGULAR';

INSERT INTO "funds" ("id", "church_id", "name", "kind")
SELECT gen_random_uuid(), c."id", 'Diezmos', 'TITHES'
FROM "churches" c
WHERE NOT EXISTS (SELECT 1 FROM "funds" f WHERE f."church_id" = c."id" AND f."kind" = 'TITHES');

INSERT INTO "funds" ("id", "church_id", "name", "kind")
SELECT gen_random_uuid(), c."id", 'Ofrendas', 'OFFERINGS'
FROM "churches" c
WHERE NOT EXISTS (SELECT 1 FROM "funds" f WHERE f."church_id" = c."id" AND f."kind" = 'OFFERINGS');

ALTER TABLE "funds" FORCE ROW LEVEL SECURITY;
ALTER TABLE "churches" FORCE ROW LEVEL SECURITY;

-- Only an income carries a member (the tithe); an expense never does.
ALTER TABLE "entries" ADD CONSTRAINT "entries_member_only_income" CHECK ("member_id" IS NULL OR "type" = 'INCOME');
