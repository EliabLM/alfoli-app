-- ---------------------------------------------------------------------------
-- The owner role runs the console commands (church:pending lists the churches
-- that wait for activation). FORCE ROW LEVEL SECURITY applies to the owner
-- too, so without a church entered it reads none. This policy lets the role
-- that runs the migrations READ every church while it has entered none: once
-- it enters one it sees only that one, as before. It cannot change one it has
-- not entered, and the app role (another role) is not covered.
-- Only additive: the previous version of the app does not notice it.
-- ---------------------------------------------------------------------------

CREATE POLICY owner_reads_all ON "churches" FOR SELECT TO CURRENT_USER USING (NULLIF(current_setting('app.church_id', true), '') IS NULL);
