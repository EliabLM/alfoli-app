-- ---------------------------------------------------------------------------
-- Cuentas (spec #155, issue #157): where the money is, each with its own
-- balance. Every church has the account Efectivo, kept by the pastors, marked
-- by its kind so it can be renamed; the others (a Nequi, a bank account) are
-- REGULAR. The channel of the entries stays while the app moves to the
-- accounts piece by piece; the next migration ties each entry to its account.
--
-- Forced RLS like every church table. Names are unique per church whatever
-- the capitals, accents or extra spaces, folded as the unique name of a
-- member (20261209000000_member_names_without_any_accent); the expression
-- cannot be written in schema.prisma, so it lives only here. A partial unique
-- index allows one Efectivo per church.
--
-- The churches that already exist get their two accounts: Efectivo, for what
-- was cash, and «Nequi del tesorero», for what was a transfer. A church
-- created later gets them from the onboarding. Running it again changes
-- nothing. FORCE applies RLS to the owner too, so it is lifted only for this
-- data change, inside one transaction.
-- ---------------------------------------------------------------------------

BEGIN;

DO $$
BEGIN
  CREATE TYPE "MoneyAccountKind" AS ENUM ('REGULAR', 'CASH');
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS "money_accounts" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "MoneyAccountKind" NOT NULL DEFAULT 'REGULAR',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "money_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "money_accounts_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- Target of the entries' foreign key, so an entry cannot point to an account of another church.
CREATE UNIQUE INDEX IF NOT EXISTS "money_accounts_church_id_id_key" ON "money_accounts"("church_id", "id");

-- Implied by the folded one below; Prisma still expects it, as in the other catalogs.
CREATE UNIQUE INDEX IF NOT EXISTS "money_accounts_church_id_name_key" ON "money_accounts"("church_id", "name");

CREATE UNIQUE INDEX IF NOT EXISTS "money_accounts_church_id_normalized_name_key"
  ON "money_accounts"(
    "church_id",
    lower(regexp_replace(
      normalize(btrim(regexp_replace("name", '\s+', ' ', 'g')), NFD),
      '[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]', '', 'g'
    ))
  );

-- One Efectivo per church.
CREATE UNIQUE INDEX IF NOT EXISTS "money_accounts_one_cash_per_church" ON "money_accounts"("church_id") WHERE "kind" = 'CASH';

ALTER TABLE "money_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "money_accounts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS church_isolation ON "money_accounts";
CREATE POLICY church_isolation ON "money_accounts"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

ALTER TABLE "churches" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "money_accounts" NO FORCE ROW LEVEL SECURITY;

INSERT INTO "money_accounts" ("id", "church_id", "name", "kind")
SELECT gen_random_uuid(), c."id", 'Efectivo', 'CASH'
FROM "churches" c
WHERE NOT EXISTS (SELECT 1 FROM "money_accounts" a WHERE a."church_id" = c."id" AND a."kind" = 'CASH');

INSERT INTO "money_accounts" ("id", "church_id", "name", "kind")
SELECT gen_random_uuid(), c."id", 'Nequi del tesorero', 'REGULAR'
FROM "churches" c
WHERE NOT EXISTS (SELECT 1 FROM "money_accounts" a WHERE a."church_id" = c."id" AND a."kind" = 'REGULAR');

ALTER TABLE "money_accounts" FORCE ROW LEVEL SECURITY;
ALTER TABLE "churches" FORCE ROW LEVEL SECURITY;

COMMIT;
