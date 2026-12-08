-- ---------------------------------------------------------------------------
-- Several cash offerings per count (spec #128, story 10): the loose cash is no
-- longer one amount per reconciliation. The mark, its foreign key and its check
-- stay on each of them, and the one already recorded is the first of the list:
-- no data changes.
-- ---------------------------------------------------------------------------

DROP INDEX "entries_one_loose_cash";
