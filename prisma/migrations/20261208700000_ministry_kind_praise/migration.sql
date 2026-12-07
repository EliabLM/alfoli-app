-- The ministry of praise is recognised by kind, so it can be renamed
-- (story 34). A new value cannot be used in the same transaction that adds it:
-- the next migration marks and creates the ministry.
ALTER TYPE "MinistryKind" ADD VALUE IF NOT EXISTS 'PRAISE';
