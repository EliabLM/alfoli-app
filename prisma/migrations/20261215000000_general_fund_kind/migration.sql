-- ---------------------------------------------------------------------------
-- Un solo fondo General para diezmos y ofrendas (issue #162, ADR 0003). The
-- kind of the fund General and the class of an income. A new value of an enum
-- cannot be used in the same transaction that adds it: the next migrations use
-- them.
-- ---------------------------------------------------------------------------

ALTER TYPE "FundKind" ADD VALUE IF NOT EXISTS 'GENERAL';

CREATE TYPE "IncomeClass" AS ENUM ('TITHE', 'OFFERING');
