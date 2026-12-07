-- No two members of a church share a name, ignoring capitals, accents and extra
-- spaces (#46). The domain is the rule; this index is the backstop for two
-- requests at once. The expression cannot be written in schema.prisma, so it
-- lives only here. The translate() folds the accents of Spanish names the way
-- the domain's `fold` does.

-- Members saved before the rule may already repeat a name. The migration must
-- not fail on them and must not lose anyone (their tithes point to the id), so
-- the later ones of each group (by creation date) get " (2)", " (3)"... after
-- their name; the treasurer can then see and fix them. Nothing is deleted and
-- active or not stays as it was. The owner is also subject to the forced
-- policy, so it is switched off for this one statement and switched back on.
ALTER TABLE "members" NO FORCE ROW LEVEL SECURITY;

WITH keyed AS (
  SELECT
    "id",
    btrim(regexp_replace("name", '\s+', ' ', 'g')) AS clean_name,
    row_number() OVER (
      PARTITION BY "church_id", translate(lower(btrim(regexp_replace("name", '\s+', ' ', 'g'))), 'áàäâéèëêíìïîóòöôúùüûñ', 'aaaaeeeeiiiioooouuuun')
      ORDER BY "created_at", "id"
    ) AS position
  FROM "members"
)
UPDATE "members"
SET "name" = keyed.clean_name || ' (' || keyed.position || ')'
FROM keyed
WHERE "members"."id" = keyed."id" AND keyed.position > 1;

ALTER TABLE "members" FORCE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX "members_church_id_normalized_name_key"
  ON "members"("church_id", translate(lower(btrim(regexp_replace("name", '\s+', ' ', 'g'))), 'áàäâéèëêíìïîóòöôúùüûñ', 'aaaaeeeeiiiioooouuuun'));
