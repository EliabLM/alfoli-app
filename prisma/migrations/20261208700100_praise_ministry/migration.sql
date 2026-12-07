-- ---------------------------------------------------------------------------
-- One ministry of praise per church, found by kind. The churches that already
-- exist get it: the ministry called «alabanzas» or «alabanza» (whatever the
-- capitals, accents or spaces) is marked, and a church without either gets one.
-- Running it again changes nothing. FORCE applies RLS to the owner too, so it
-- is lifted only for this data change, inside one transaction.
-- ---------------------------------------------------------------------------

BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS "ministries_one_praise_per_church" ON "ministries"("church_id") WHERE "kind" = 'PRAISE';

ALTER TABLE "churches" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "ministries" NO FORCE ROW LEVEL SECURITY;

-- The ministry of praise is never deactivated, so the one marked is reactivated.
UPDATE "ministries" SET "kind" = 'PRAISE', "active" = true
WHERE "id" IN (
  SELECT DISTINCT ON (m."church_id") m."id"
  FROM (
    SELECT "id", "church_id", "created_at",
      trim(regexp_replace(
        regexp_replace(normalize(lower("name"), NFD), '[̀-ͯ]', '', 'g'),
        '\s+', ' ', 'g'
      )) AS "plain_name"
    FROM "ministries"
    WHERE "kind" = 'REGULAR'
  ) m
  WHERE m."plain_name" IN ('alabanzas', 'alabanza')
    AND NOT EXISTS (SELECT 1 FROM "ministries" p WHERE p."church_id" = m."church_id" AND p."kind" = 'PRAISE')
  ORDER BY m."church_id", (m."plain_name" = 'alabanzas') DESC, m."created_at", m."id"
);

-- The name can only be taken by the ministry Administración renamed to it: that
-- church is left without one instead of stopping the app from starting.
INSERT INTO "ministries" ("id", "church_id", "name", "kind")
SELECT gen_random_uuid(), c."id", 'Alabanzas', 'PRAISE'
FROM "churches" c
WHERE NOT EXISTS (SELECT 1 FROM "ministries" m WHERE m."church_id" = c."id" AND m."kind" = 'PRAISE')
  AND NOT EXISTS (SELECT 1 FROM "ministries" m WHERE m."church_id" = c."id" AND lower(m."name") = 'alabanzas');

ALTER TABLE "ministries" FORCE ROW LEVEL SECURITY;
ALTER TABLE "churches" FORCE ROW LEVEL SECURITY;

COMMIT;
