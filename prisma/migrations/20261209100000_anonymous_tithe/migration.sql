-- ---------------------------------------------------------------------------
-- Diezmo anónimo (spec 113, stories 27 to 33): a tithe whose giver is not
-- identified is an income of the fund of tithes without a member, marked as
-- anonymous. A tithe is no longer told by carrying a member. The entries keep
-- their forced RLS; the new column is false for every entry already saved.
-- ---------------------------------------------------------------------------

-- AlterTable
ALTER TABLE "entries" ADD COLUMN "anonymous" BOOLEAN NOT NULL DEFAULT false;

-- Only an income (or its reversal) can be anonymous, and then it has no member.
ALTER TABLE "entries" ADD CONSTRAINT "entries_anonymous_without_member" CHECK (
  NOT "anonymous" OR ("member_id" IS NULL AND "type"::text IN ('INCOME', 'REVERSAL'))
);

-- ---------------------------------------------------------------------------
-- The rest of the rule depends on the kind of the fund, which a CHECK cannot
-- see. It runs when an income is written or what the rule looks at changes, so
-- taking a pending entry into a reconciliation does not check old ones again.
-- A reversal copies its original (see below). A fund that is not visible is
-- left to the foreign key and to RLS.
-- ---------------------------------------------------------------------------

CREATE FUNCTION "income_follows_tithe_rule"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  fund_kind text;
BEGIN
  SELECT kind::text INTO fund_kind FROM "funds" WHERE id = NEW.fund_id AND church_id = NEW.church_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF fund_kind = 'TITHES' THEN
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

CREATE TRIGGER "entries_tithe_rule" BEFORE INSERT OR UPDATE OF "type", "fund_id", "member_id", "anonymous" ON "entries"
  FOR EACH ROW WHEN (NEW.type = 'INCOME') EXECUTE FUNCTION "income_follows_tithe_rule"();

-- The reversal of an anonymous tithe is anonymous too.
CREATE OR REPLACE FUNCTION "reversal_matches_original"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  original "entries"%ROWTYPE;
BEGIN
  SELECT * INTO original FROM "entries" WHERE id = NEW.reverses_id AND church_id = NEW.church_id;
  IF NOT FOUND OR original.reconciliation_id IS NULL OR original.reverses_id IS NOT NULL THEN
    RAISE EXCEPTION 'a reversal needs a reconciled entry of the church that is not a reversal' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.amount, NEW.fund_id, NEW.channel, NEW.to_fund_id, NEW.to_channel, NEW.member_id, NEW.anonymous, NEW.ministry_id, NEW.line_item_id, NEW.related_party)
     IS DISTINCT FROM
     (original.amount, original.fund_id, original.channel, original.to_fund_id, original.to_channel, original.member_id, original.anonymous, original.ministry_id, original.line_item_id, original.related_party)
  THEN
    RAISE EXCEPTION 'a reversal is the inverse of its original: the same money' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
