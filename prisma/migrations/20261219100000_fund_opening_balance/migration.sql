-- ---------------------------------------------------------------------------
-- Issue 172 of spec 168: the opening balance a fund is created with, what it
-- already had on paper. It is a movement of the fund, outside the book as the
-- outflows are: no account and no reconciliation takes it. The table, its RLS
-- and its trigger stay as they are. No data changes.
-- ---------------------------------------------------------------------------

ALTER TYPE "FundEntryType" ADD VALUE IF NOT EXISTS 'OPENING_BALANCE';
