-- CreateEnum
CREATE TYPE "EntryType" AS ENUM ('INCOME');

-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('CASH', 'TRANSFER');

-- CreateTable
CREATE TABLE "entries" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "type" "EntryType" NOT NULL,
    "date" DATE NOT NULL,
    "concept" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "fund_id" UUID NOT NULL,
    "channel" "Channel" NOT NULL,
    "recorded_by" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "entries_church_id_date_idx" ON "entries"("church_id", "date");

-- CreateIndex
CREATE INDEX "entries_church_id_fund_id_idx" ON "entries"("church_id", "fund_id");

-- CreateIndex
CREATE UNIQUE INDEX "funds_church_id_id_key" ON "funds"("church_id", "id");

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_church_id_fund_id_fkey" FOREIGN KEY ("church_id", "fund_id") REFERENCES "funds"("church_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- An amount is always positive: the type says which way it goes. Decimal(14,2),
-- never a float (AGENTS.md).
-- ---------------------------------------------------------------------------

ALTER TABLE "entries" ADD CONSTRAINT "entries_amount_positive" CHECK ("amount" > 0);

-- ---------------------------------------------------------------------------
-- Entries: forced RLS like every church table (spec #1, story 9). The foreign
-- key to funds goes through (church_id, fund_id): RLS does not filter foreign
-- key checks, so the pair is what keeps an entry from pointing to a fund of
-- another church. It is RESTRICT: a fund with entries is only deactivated.
-- ---------------------------------------------------------------------------

ALTER TABLE "entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "entries" FORCE ROW LEVEL SECURITY;
CREATE POLICY church_isolation ON "entries"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);
