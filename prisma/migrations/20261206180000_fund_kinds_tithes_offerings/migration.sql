-- The funds of tithes and offerings are recognised by kind, so they can be
-- renamed (story 23 and 24). A new value cannot be used in the same transaction
-- that adds it: the next migration marks and creates the funds.
ALTER TYPE "FundKind" ADD VALUE 'TITHES';
ALTER TYPE "FundKind" ADD VALUE 'OFFERINGS';
