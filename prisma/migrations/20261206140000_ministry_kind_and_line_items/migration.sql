-- CreateEnum
CREATE TYPE "MinistryKind" AS ENUM ('REGULAR', 'ADMINISTRATION');

-- AlterTable
ALTER TABLE "ministries" ADD COLUMN     "kind" "MinistryKind" NOT NULL DEFAULT 'REGULAR';

-- CreateTable
CREATE TABLE "line_items" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "line_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "line_items_church_id_name_key" ON "line_items"("church_id", "name");

-- AddForeignKey
ALTER TABLE "line_items" ADD CONSTRAINT "line_items_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Administración: recognised by kind, so it can be renamed. One per church.
-- The onboarding script created it by name; mark the existing rows. FORCE
-- applies RLS to the owner too, so it is lifted only for this update.
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX "ministries_one_administration_per_church" ON "ministries"("church_id") WHERE "kind" = 'ADMINISTRATION';

ALTER TABLE "ministries" NO FORCE ROW LEVEL SECURITY;
UPDATE "ministries" SET "kind" = 'ADMINISTRATION' WHERE "name" = 'Administración';
ALTER TABLE "ministries" FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Line items: forced RLS like every church table (spec #1, story 9).
-- ---------------------------------------------------------------------------

ALTER TABLE "line_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "line_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY church_isolation ON "line_items"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);
