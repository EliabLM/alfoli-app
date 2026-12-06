-- CreateEnum
CREATE TYPE "MemberType" AS ENUM ('PERSON', 'FAMILY');

-- CreateTable
CREATE TABLE "members" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "MemberType" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "members_church_id_name_key" ON "members"("church_id", "name");

-- AddForeignKey
ALTER TABLE "members" ADD CONSTRAINT "members_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Names are unique per church whatever the capitals, as the domain compares
-- them. The expression index cannot be written in schema.prisma.
CREATE UNIQUE INDEX "members_church_id_lower_name_key" ON "members"("church_id", lower("name"));

-- ---------------------------------------------------------------------------
-- Forced RLS like every church table (spec #1, story 9).
-- ---------------------------------------------------------------------------

ALTER TABLE "members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "members" FORCE ROW LEVEL SECURITY;
CREATE POLICY church_isolation ON "members"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);
