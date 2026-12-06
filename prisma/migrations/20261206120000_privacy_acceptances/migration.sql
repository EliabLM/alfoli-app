-- CreateTable
CREATE TABLE "privacy_acceptances" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "notice_version" TEXT NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "privacy_acceptances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "privacy_acceptances_church_id_user_id_notice_version_key" ON "privacy_acceptances"("church_id", "user_id", "notice_version");

-- AddForeignKey
ALTER TABLE "privacy_acceptances" ADD CONSTRAINT "privacy_acceptances_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "privacy_acceptances" ADD CONSTRAINT "privacy_acceptances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- Forced RLS like every church table (spec #1, story 9) and append-only: the
-- app role gets UPDATE and DELETE through default privileges
-- (scripts/db/provision-roles.sql); take them back without naming the role,
-- which differs per environment.
-- ---------------------------------------------------------------------------

ALTER TABLE "privacy_acceptances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "privacy_acceptances" FORCE ROW LEVEL SECURITY;
CREATE POLICY church_isolation ON "privacy_acceptances"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

DO $$
DECLARE
  grantee_name text;
BEGIN
  FOR grantee_name IN
    SELECT DISTINCT grantee::regrole::text
    FROM pg_class c, aclexplode(c.relacl) acl
    WHERE c.oid = '"privacy_acceptances"'::regclass
      AND acl.grantee <> 0
      AND acl.grantee <> (SELECT oid FROM pg_roles WHERE rolname = current_user)
  LOOP
    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON "privacy_acceptances" FROM %s', grantee_name);
  END LOOP;
  REVOKE UPDATE, DELETE, TRUNCATE ON "privacy_acceptances" FROM PUBLIC;
END
$$;
