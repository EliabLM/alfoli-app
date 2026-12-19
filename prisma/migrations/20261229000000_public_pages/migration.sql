-- ---------------------------------------------------------------------------
-- The short identifier of a church (spec #371, story 34). It is what goes in
-- the public address of its policy, so it must not be guessed: ten characters
-- of an alphabet of 32, taken from the 122 random bits of gen_random_uuid()
-- (50 bits). It is the default of the column, so a church inserted by the
-- previous version of the app, which does not name it, gets one too.
-- ---------------------------------------------------------------------------

CREATE FUNCTION generate_church_public_id() RETURNS text
LANGUAGE sql VOLATILE
AS $$
  SELECT string_agg(substr(alphabet.letters, (get_byte(source.bytes, picked.position) % 32) + 1, 1), '' ORDER BY picked.ordinal)
  FROM (SELECT decode(replace(gen_random_uuid()::text, '-', ''), 'hex') AS bytes) AS source,
       (SELECT '0123456789abcdefghjkmnpqrstvwxyz'::text AS letters) AS alphabet,
       unnest(ARRAY[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) WITH ORDINALITY AS picked(position, ordinal)
$$;

ALTER TABLE "churches" ADD COLUMN "public_id" TEXT NOT NULL DEFAULT generate_church_public_id();
ALTER TABLE "churches" ADD COLUMN "legend_downloaded_at" TIMESTAMPTZ(3);

ALTER TABLE "churches" ADD CONSTRAINT "churches_public_id_format" CHECK ("public_id" ~ '^[0-9a-hjkmnp-tv-z]{10}$');

-- CreateIndex
CREATE UNIQUE INDEX "churches_public_id_key" ON "churches"("public_id");

-- ---------------------------------------------------------------------------
-- A public page has no session, so no church in the RLS context. This policy
-- lets the app role read a church only when the transaction names its short
-- identifier in app.public_id and the church is active. It matches by
-- equality: with no identifier, an unknown one, a part of one or a church that
-- is not active it matches no row, so churches cannot be listed or walked.
-- The other policy (church_isolation) is untouched.
-- ---------------------------------------------------------------------------

CREATE POLICY public_policy_by_public_id ON "churches" FOR SELECT
  USING (status = 'ACTIVE' AND public_id = NULLIF(current_setting('app.public_id', true), ''));
