-- CreateTable
CREATE TABLE "feature_flags" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "feature_flags_key_format" CHECK ("key" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$')
);

-- CreateTable
CREATE TABLE "church_feature_flags" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "church_feature_flags_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "church_feature_flags_key_format" CHECK ("key" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$')
);

-- CreateTable
CREATE TABLE "system_audit_logs" (
    "id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seq" BIGINT GENERATED ALWAYS AS IDENTITY,

    CONSTRAINT "system_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "church_feature_flags_church_id_key_key" ON "church_feature_flags"("church_id", "key");

-- CreateIndex
CREATE INDEX "system_audit_logs_seq_idx" ON "system_audit_logs"("seq");

-- AddForeignKey
ALTER TABLE "church_feature_flags" ADD CONSTRAINT "church_feature_flags_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- The value of a flag per church: forced RLS like every church table.
-- ---------------------------------------------------------------------------

ALTER TABLE "church_feature_flags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "church_feature_flags" FORCE ROW LEVEL SECURITY;
CREATE POLICY church_isolation ON "church_feature_flags"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- The general value of a flag has no church. Everyone reads it; only the
-- owner of the table writes it. The app role gets INSERT, UPDATE and DELETE
-- through default privileges (scripts/db/provision-roles.sql): take them back
-- without naming the role, which differs per environment. Forced RLS applies
-- to the owner too, so its policy names the owner by what pg_class says.
-- ---------------------------------------------------------------------------

ALTER TABLE "feature_flags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "feature_flags" FORCE ROW LEVEL SECURITY;
CREATE POLICY everyone_reads ON "feature_flags" FOR SELECT USING (true);
CREATE POLICY owner_writes ON "feature_flags"
  USING (current_user = (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = '"feature_flags"'::regclass))
  WITH CHECK (current_user = (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = '"feature_flags"'::regclass));

-- ---------------------------------------------------------------------------
-- The system audit log has no church: it records what no church log can (a
-- general flag change, the purge of a church). The app role has no access at
-- all; only the owner writes and reads it.
-- ---------------------------------------------------------------------------

ALTER TABLE "system_audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "system_audit_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON "system_audit_logs"
  USING (current_user = (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = '"system_audit_logs"'::regclass))
  WITH CHECK (current_user = (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = '"system_audit_logs"'::regclass));

DO $$
DECLARE
  grantee_name text;
BEGIN
  FOR grantee_name IN
    SELECT DISTINCT grantee::regrole::text
    FROM pg_class c, aclexplode(c.relacl) acl
    WHERE c.oid = '"feature_flags"'::regclass
      AND acl.grantee <> 0
      AND acl.grantee <> (SELECT oid FROM pg_roles WHERE rolname = current_user)
  LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON "feature_flags" FROM %s', grantee_name);
  END LOOP;
  REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON "feature_flags" FROM PUBLIC;

  FOR grantee_name IN
    SELECT DISTINCT grantee::regrole::text
    FROM pg_class c, aclexplode(c.relacl) acl
    WHERE c.oid = '"system_audit_logs"'::regclass
      AND acl.grantee <> 0
      AND acl.grantee <> (SELECT oid FROM pg_roles WHERE rolname = current_user)
  LOOP
    EXECUTE format('REVOKE ALL ON "system_audit_logs" FROM %s', grantee_name);
  END LOOP;
  REVOKE ALL ON "system_audit_logs" FROM PUBLIC;
END
$$;
