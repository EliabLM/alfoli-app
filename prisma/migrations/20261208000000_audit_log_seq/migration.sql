-- The audit log is shown newest first. The entries of one transaction share
-- `created_at` and the id is a random UUID, so neither gives the real order;
-- `seq` does. It is an identity column: the app role needs no grant on a
-- sequence, and ALWAYS refuses a value written by hand. Rows that already
-- exist are numbered as the table stores them, which for an append-only table
-- is the order they were written.
ALTER TABLE "audit_logs" ADD COLUMN "seq" BIGINT GENERATED ALWAYS AS IDENTITY;

-- CreateIndex
CREATE INDEX "audit_logs_church_id_seq_idx" ON "audit_logs"("church_id", "seq");
