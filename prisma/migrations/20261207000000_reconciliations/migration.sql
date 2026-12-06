-- CreateEnum
CREATE TYPE "ReconciliationStatus" AS ENUM ('OPEN', 'CLOSED');

-- AlterTable
ALTER TABLE "entries" ADD COLUMN     "reconciliation_id" UUID;

-- CreateTable
CREATE TABLE "reconciliations" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "status" "ReconciliationStatus" NOT NULL DEFAULT 'OPEN',
    "fortnight" DATE NOT NULL,
    "meeting_date" DATE NOT NULL,
    "opened_by" TEXT NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_by" TEXT,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_attendees" (
    "church_id" UUID NOT NULL,
    "reconciliation_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "reconciliation_attendees_pkey" PRIMARY KEY ("reconciliation_id","user_id")
);

-- CreateIndex
CREATE INDEX "reconciliations_church_id_closed_at_idx" ON "reconciliations"("church_id", "closed_at");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliations_church_id_id_key" ON "reconciliations"("church_id", "id");

-- CreateIndex
CREATE INDEX "reconciliation_attendees_church_id_user_id_idx" ON "reconciliation_attendees"("church_id", "user_id");

-- CreateIndex
CREATE INDEX "entries_church_id_reconciliation_id_idx" ON "entries"("church_id", "reconciliation_id");

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_reconciliation_id_fkey" FOREIGN KEY ("church_id", "reconciliation_id") REFERENCES "reconciliations"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_opened_by_fkey" FOREIGN KEY ("opened_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_attendees" ADD CONSTRAINT "reconciliation_attendees_church_id_reconciliation_id_fkey" FOREIGN KEY ("church_id", "reconciliation_id") REFERENCES "reconciliations"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_attendees" ADD CONSTRAINT "reconciliation_attendees_church_id_user_id_fkey" FOREIGN KEY ("church_id", "user_id") REFERENCES "memberships"("church_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Conciliación (spec #1, stories 36, 41, 53, 54 and 57; ADR 0002). Forced RLS
-- like every church table (story 9). The foreign keys go through church_id:
-- RLS does not filter foreign key checks, so the pairs keep an entry from
-- pointing to a reconciliation of another church, and an attendee from being
-- someone who is not of the church (the key goes to the membership).
-- ---------------------------------------------------------------------------

ALTER TABLE "reconciliations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reconciliations" FORCE ROW LEVEL SECURITY;
CREATE POLICY church_isolation ON "reconciliations"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

ALTER TABLE "reconciliation_attendees" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reconciliation_attendees" FORCE ROW LEVEL SECURITY;
CREATE POLICY church_isolation ON "reconciliation_attendees"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);

-- Only one open reconciliation per church.
CREATE UNIQUE INDEX "reconciliations_one_open_per_church" ON "reconciliations"("church_id") WHERE "status" = 'OPEN';

-- An open one has not been closed by anybody; a closed one says who and when.
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_closed_fields" CHECK (
  ("status" = 'OPEN' AND "closed_at" IS NULL AND "closed_by" IS NULL)
  OR ("status" = 'CLOSED' AND "closed_at" IS NOT NULL AND "closed_by" IS NOT NULL)
);

-- ---------------------------------------------------------------------------
-- What is closed stays as it is, even if the service is skipped (ADR 0002: a
-- delivered report never changes). Each trigger looks at where the row comes
-- from (OLD) and where it goes (NEW):
-- - an entry is born pending: an INSERT brings no reconciliation_id;
-- - a reconciled entry is not edited or deleted, only reversed (story 36);
-- - a pending entry is taken only by an OPEN reconciliation;
-- - a closed reconciliation is never reopened or deleted;
-- - an attendee enters, moves or leaves only an OPEN reconciliation.
-- Closing writes in that order (attendees, entries, then CLOSED), so it passes.
-- Row triggers do not fire on TRUNCATE, which only the owner has.
-- ---------------------------------------------------------------------------

CREATE FUNCTION "reconciliation_is_open"(target uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM "reconciliations" WHERE id = target AND status = 'OPEN')
$$;

CREATE FUNCTION "reconciled_entry_is_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.reconciliation_id IS NOT NULL THEN
      RAISE EXCEPTION 'a new entry is pending: it has no reconciliation' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.reconciliation_id IS NOT NULL THEN
    RAISE EXCEPTION 'entry % is reconciled: it is not changed, only reversed', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NEW.reconciliation_id IS NOT NULL AND NOT "reconciliation_is_open"(NEW.reconciliation_id) THEN
    RAISE EXCEPTION 'entry % is taken only by an open reconciliation', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "entries_reconciled_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "entries"
  FOR EACH ROW EXECUTE FUNCTION "reconciled_entry_is_frozen"();

CREATE FUNCTION "closed_reconciliation_is_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'CLOSED' THEN
    RAISE EXCEPTION 'reconciliation % is closed: it is never reopened', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "reconciliations_closed_frozen" BEFORE UPDATE OR DELETE ON "reconciliations"
  FOR EACH ROW EXECUTE FUNCTION "closed_reconciliation_is_frozen"();

CREATE FUNCTION "closed_reconciliation_attendees_are_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND NOT "reconciliation_is_open"(OLD.reconciliation_id) THEN
    RAISE EXCEPTION 'reconciliation % is closed: its attendees do not change', OLD.reconciliation_id USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NOT "reconciliation_is_open"(NEW.reconciliation_id) THEN
    RAISE EXCEPTION 'an attendee enters only an open reconciliation' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "reconciliation_attendees_closed_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "reconciliation_attendees"
  FOR EACH ROW EXECUTE FUNCTION "closed_reconciliation_attendees_are_frozen"();
