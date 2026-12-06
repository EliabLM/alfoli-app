-- CreateEnum
CREATE TYPE "FundKind" AS ENUM ('REGULAR', 'TITHE_OF_TITHES');

-- AlterTable
ALTER TABLE "funds" ADD COLUMN     "kind" "FundKind" NOT NULL DEFAULT 'REGULAR',
ADD COLUMN     "restricted" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_logs_church_id_created_at_idx" ON "audit_logs"("church_id", "created_at");

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- Diezmo de diezmos: recognised by kind, so it can be renamed. One per church.
-- The onboarding script created it by name; mark the existing rows. FORCE
-- applies RLS to the owner too, so it is lifted only for this update.
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX "funds_one_tithe_of_tithes_per_church" ON "funds"("church_id") WHERE "kind" = 'TITHE_OF_TITHES';

ALTER TABLE "funds" NO FORCE ROW LEVEL SECURITY;
UPDATE "funds" SET "kind" = 'TITHE_OF_TITHES' WHERE "name" = 'Diezmo de diezmos';
ALTER TABLE "funds" FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Audit log: forced RLS like every church table (spec #1, story 9) and
-- append-only (story 59). The app role gets UPDATE and DELETE through default
-- privileges (scripts/db/provision-roles.sql); take them back without naming
-- the role, which differs per environment.
-- ---------------------------------------------------------------------------

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY church_isolation ON "audit_logs"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

DO $$
DECLARE
  grantee_name text;
BEGIN
  FOR grantee_name IN
    SELECT DISTINCT grantee::regrole::text
    FROM pg_class c, aclexplode(c.relacl) acl
    WHERE c.oid = '"audit_logs"'::regclass
      AND acl.grantee <> 0
      AND acl.grantee <> (SELECT oid FROM pg_roles WHERE rolname = current_user)
  LOOP
    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON "audit_logs" FROM %s', grantee_name);
  END LOOP;
  REVOKE UPDATE, DELETE, TRUNCATE ON "audit_logs" FROM PUBLIC;
END
$$;
