BEGIN;

-- ---------------------------------------------------------------------------
-- An offering may carry its member (ADR 0074). The rule goes by the class: a
-- tithe carries its member or is anonymous; an offering may carry a member and
-- is never anonymous; an income with no class carries neither. This only loosens
-- the rule of before, so the previous version of the app keeps working.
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
  ELSIF NEW.anonymous THEN
    RAISE EXCEPTION 'only a tithe is anonymous' USING ERRCODE = 'check_violation';
  ELSIF NEW.income_class IS NULL AND NEW.member_id IS NOT NULL THEN
    RAISE EXCEPTION 'only a tithe or an offering carries a member' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

COMMIT;
