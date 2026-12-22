-- The time on the device of what the treasurer recorded without connection
-- (spec #435, issue #437). Null means it was recorded with connection, as
-- everything before. Additive: the previous version of the app does not name
-- the column.
ALTER TABLE "audit_logs" ADD COLUMN "device_at" TIMESTAMPTZ(3);
