-- Saldo inicial (spec #1, story 19). The new value is added alone: it cannot be
-- used in the same transaction that adds it, and the next migration does.

-- AlterEnum
ALTER TYPE "EntryType" ADD VALUE 'OPENING_BALANCE' BEFORE 'REVERSAL';
