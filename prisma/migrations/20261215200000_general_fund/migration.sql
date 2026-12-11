-- ---------------------------------------------------------------------------
-- DESTRUCTIVE (issue #162, ADR 0003): joins the funds of tithes and of
-- offerings in one fund General. In each church it
--   creates the fund General («General», or «Fondo General» where a fund is
--     already called General);
--   marks the class of each income of those funds, and of its reversal: tithe
--     the ones of the fund of tithes, offering those of the fund of offerings
--     (an opening balance is neither: none has a class);
--   DELETES the transfers between those two funds, and their reversals: inside
--     the fund General they would move nothing;
--   adds up in one the opening balances both funds had in the same account,
--     and DELETES the one of the offerings;
--   moves every entry of those funds to the fund General, without changing an
--     amount, a date or an account;
--   leaves those funds RETIRED: deactivated for good and without entries;
--   takes the kinds TITHES and OFFERINGS out of the type FundKind.
-- The reconciled entries are written here, and only here: the triggers that
-- keep them frozen are lifted while the entries move, and come back after.
--
-- It refuses to run, and changes nothing, where an opening balance it would add
-- up has a reversal: the reversal would no longer be the inverse of its
-- original.
-- ---------------------------------------------------------------------------

BEGIN;

-- FORCE applies RLS to the owner too: lifted so the migration sees every church.
ALTER TABLE "churches" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "funds" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "entries" NO FORCE ROW LEVEL SECURITY;

-- The funds of before, with the class of their incomes.
CREATE TEMPORARY TABLE "funds_before" ON COMMIT DROP AS
SELECT "id", "church_id", CASE "kind" WHEN 'TITHES' THEN 'TITHE'::"IncomeClass" ELSE 'OFFERING'::"IncomeClass" END AS "class"
FROM "funds" WHERE "kind" IN ('TITHES', 'OFFERINGS');

-- The opening balances of tithes and of offerings in the same account, by pair.
CREATE TEMPORARY TABLE "joined_openings" ON COMMIT DROP AS
SELECT t."id" AS "kept", o."id" AS "dropped", t."amount" + o."amount" AS "amount"
FROM "entries" t
JOIN "funds_before" tf ON tf."id" = t."fund_id" AND tf."class" = 'TITHE'
JOIN "entries" o ON o."church_id" = t."church_id" AND o."account_id" = t."account_id" AND o."type" = 'OPENING_BALANCE'
JOIN "funds_before" ofund ON ofund."id" = o."fund_id" AND ofund."class" = 'OFFERING'
WHERE t."type" = 'OPENING_BALANCE';

DO $$
DECLARE
  reversed integer;
BEGIN
  SELECT count(*) INTO reversed FROM "entries"
  WHERE "reverses_id" IN (SELECT "kept" FROM "joined_openings" UNION ALL SELECT "dropped" FROM "joined_openings");
  IF reversed > 0 THEN
    RAISE EXCEPTION 'the funds are not joined: % opening balances to add up have a reversal', reversed;
  END IF;
END
$$;

-- The fund General of each church.
INSERT INTO "funds" ("id", "church_id", "name", "kind")
SELECT gen_random_uuid(), c."id",
       CASE WHEN EXISTS (SELECT 1 FROM "funds" f WHERE f."church_id" = c."id" AND lower(f."name") = 'general')
            THEN 'Fondo General' ELSE 'General' END,
       'GENERAL'
FROM "churches" c
WHERE NOT EXISTS (SELECT 1 FROM "funds" f WHERE f."church_id" = c."id" AND f."kind" = 'GENERAL');

-- From here the reconciled entries are written: the user triggers of the
-- entries are lifted (the foreign keys stay).
ALTER TABLE "entries" DISABLE TRIGGER USER;

-- The class, by the fund each income was in. A reversal says the class of its
-- original. An opening balance is not a tithe nor an offering: it stays without one.
UPDATE "entries" e SET "income_class" = b."class"
FROM "funds_before" b
WHERE b."id" = e."fund_id"
  AND (e."type" = 'INCOME'
       OR (e."type" = 'REVERSAL'
           AND (SELECT o."type" FROM "entries" o WHERE o."id" = e."reverses_id") = 'INCOME'));

-- The transfers between the two funds, and their reversals first.
DO $$
DECLARE
  deleted integer;
BEGIN
  CREATE TEMPORARY TABLE "transfers_between" ON COMMIT DROP AS
  SELECT "id" FROM "entries"
  WHERE "type" = 'FUND_TRANSFER'
    AND "fund_id" IN (SELECT "id" FROM "funds_before") AND "to_fund_id" IN (SELECT "id" FROM "funds_before");
  DELETE FROM "entries" WHERE "reverses_id" IN (SELECT "id" FROM "transfers_between");
  DELETE FROM "entries" WHERE "id" IN (SELECT "id" FROM "transfers_between");
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RAISE NOTICE 'the fund General: % transfers between the funds of tithes and of offerings deleted', deleted;
END
$$;

-- One opening balance per account: the amounts added up.
UPDATE "entries" e SET "amount" = j."amount"
FROM "joined_openings" j WHERE e."id" = j."kept";
DELETE FROM "entries" WHERE "id" IN (SELECT "dropped" FROM "joined_openings");

-- Every entry of the two funds, to the fund General of its church.
UPDATE "entries" e SET "fund_id" = g."id"
FROM "funds" g
WHERE e."fund_id" IN (SELECT "id" FROM "funds_before") AND g."church_id" = e."church_id" AND g."kind" = 'GENERAL';
UPDATE "entries" e SET "to_fund_id" = g."id"
FROM "funds" g
WHERE e."to_fund_id" IN (SELECT "id" FROM "funds_before") AND g."church_id" = e."church_id" AND g."kind" = 'GENERAL';

ALTER TABLE "entries" ENABLE TRIGGER USER;

DO $$
DECLARE
  left_behind integer;
BEGIN
  SELECT count(*) INTO left_behind FROM "entries"
  WHERE "fund_id" IN (SELECT "id" FROM "funds_before") OR "to_fund_id" IN (SELECT "id" FROM "funds_before");
  IF left_behind > 0 THEN
    RAISE EXCEPTION 'the funds are not joined: % entries left in the funds of before', left_behind;
  END IF;
END
$$;

-- The funds of before stay, deactivated: the log still names them. Their kind
-- becomes RETIRED when the type is made again, below.
UPDATE "funds" SET "active" = false WHERE "id" IN (SELECT "id" FROM "funds_before");

ALTER TABLE "entries" FORCE ROW LEVEL SECURITY;
ALTER TABLE "funds" FORCE ROW LEVEL SECURITY;
ALTER TABLE "churches" FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- The kinds TITHES and OFFERINGS go: their funds are RETIRED now, and a
-- retired fund is never active again (what were recorded in it would not be a
-- tithe nor an offering). A value is not taken out of an enum: the type is
-- made again.
-- ---------------------------------------------------------------------------

DROP INDEX "funds_one_tithes_per_church";
DROP INDEX "funds_one_offerings_per_church";
DROP INDEX "funds_one_tithe_of_tithes_per_church";
DROP INDEX "funds_one_general_per_church";
ALTER TABLE "funds" ALTER COLUMN "kind" DROP DEFAULT;
ALTER TYPE "FundKind" RENAME TO "FundKind_before";
CREATE TYPE "FundKind" AS ENUM ('REGULAR', 'TITHE_OF_TITHES', 'GENERAL', 'RETIRED');
ALTER TABLE "funds" ALTER COLUMN "kind" TYPE "FundKind"
  USING (CASE WHEN "kind" IN ('TITHES', 'OFFERINGS') THEN 'RETIRED' ELSE "kind"::text END)::"FundKind";
ALTER TABLE "funds" ALTER COLUMN "kind" SET DEFAULT 'REGULAR';
DROP TYPE "FundKind_before";
CREATE UNIQUE INDEX "funds_one_tithe_of_tithes_per_church" ON "funds"("church_id") WHERE "kind" = 'TITHE_OF_TITHES';
CREATE UNIQUE INDEX "funds_one_general_per_church" ON "funds"("church_id") WHERE "kind" = 'GENERAL';
ALTER TABLE "funds" ADD CONSTRAINT "funds_retired_inactive" CHECK ("kind" <> 'RETIRED' OR NOT "active");

-- ---------------------------------------------------------------------------
-- The rule of tithe and offering goes by the class: an income of the fund
-- General is a tithe or an offering, and only it is. A tithe carries its member
-- or is anonymous; anything else carries neither.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "income_follows_tithe_rule"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  fund_kind text;
BEGIN
  SELECT kind::text INTO fund_kind FROM "funds" WHERE id = NEW.fund_id AND church_id = NEW.church_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF fund_kind = 'GENERAL' AND NEW.income_class IS NULL THEN
    RAISE EXCEPTION 'an income of the fund General is a tithe or an offering' USING ERRCODE = 'check_violation';
  END IF;
  IF fund_kind <> 'GENERAL' AND NEW.income_class IS NOT NULL THEN
    RAISE EXCEPTION 'only an income of the fund General is a tithe or an offering' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.income_class = 'TITHE' THEN
    IF NEW.member_id IS NULL AND NOT NEW.anonymous THEN
      RAISE EXCEPTION 'a tithe carries its member or is anonymous' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.member_id IS NOT NULL THEN
    RAISE EXCEPTION 'only a tithe carries a member' USING ERRCODE = 'check_violation';
  ELSIF NEW.anonymous THEN
    RAISE EXCEPTION 'only a tithe is anonymous' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER "entries_tithe_rule" ON "entries";
CREATE TRIGGER "entries_tithe_rule" BEFORE INSERT OR UPDATE OF "type", "fund_id", "income_class", "member_id", "anonymous" ON "entries"
  FOR EACH ROW WHEN (NEW.type = 'INCOME') EXECUTE FUNCTION "income_follows_tithe_rule"();

-- A reversal copies its original: the same money, of the same class.
CREATE OR REPLACE FUNCTION "reversal_matches_original"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  original "entries"%ROWTYPE;
BEGIN
  SELECT * INTO original FROM "entries" WHERE id = NEW.reverses_id AND church_id = NEW.church_id;
  IF NOT FOUND OR original.reconciliation_id IS NULL OR original.reverses_id IS NOT NULL THEN
    RAISE EXCEPTION 'a reversal needs a reconciled entry of the church that is not a reversal' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.amount, NEW.fund_id, NEW.income_class, NEW.to_fund_id, NEW.account_id, NEW.to_account_id, NEW.member_id, NEW.anonymous, NEW.ministry_id, NEW.line_item_id, NEW.related_party)
     IS DISTINCT FROM
     (original.amount, original.fund_id, original.income_class, original.to_fund_id, original.account_id, original.to_account_id, original.member_id, original.anonymous, original.ministry_id, original.line_item_id, original.related_party)
  THEN
    RAISE EXCEPTION 'a reversal is the inverse of its original: the same money' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

COMMIT;
