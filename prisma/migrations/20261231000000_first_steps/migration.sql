-- The guide of first steps in Inicio (spec #371, stories 39 to 43). The steps
-- are marked from the data; the only thing stored is when the treasurer closed
-- the guide. Null means it is still open. Additive: the previous version of the
-- app does not name the column.
ALTER TABLE "churches" ADD COLUMN "first_steps_closed_at" TIMESTAMPTZ(3);
