-- Submissions (issue 301, ADR 0061): the id a form sends with a record, so
-- repeating a send that got no answer does not record the money twice. It is
-- saved in the same transaction as the entry and the audit log, and the
-- primary key, per church, is what stops the second one. entry_id has no
-- foreign key: a pending entry can be deleted, and the send stays spent.
--
-- Forced RLS like every church table, and append-only like the audit log. It
-- only adds a table: the previous version of the app does not see it.

BEGIN;

CREATE TABLE IF NOT EXISTS "submissions" (
    "church_id" UUID NOT NULL,
    "id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "entry_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("church_id", "id"),
    CONSTRAINT "submissions_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

ALTER TABLE "submissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "submissions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS church_isolation ON "submissions";
CREATE POLICY church_isolation ON "submissions"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

DO $$
DECLARE
  grantee_name text;
BEGIN
  FOR grantee_name IN
    SELECT DISTINCT grantee::regrole::text
    FROM pg_class c, aclexplode(c.relacl) acl
    WHERE c.oid = '"submissions"'::regclass
      AND acl.grantee <> 0
      AND acl.grantee <> (SELECT oid FROM pg_roles WHERE rolname = current_user)
  LOOP
    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON "submissions" FROM %s', grantee_name);
  END LOOP;
  REVOKE UPDATE, DELETE, TRUNCATE ON "submissions" FROM PUBLIC;
END
$$;

COMMIT;
