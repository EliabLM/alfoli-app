-- Names are unique per church whatever the capitals, as the domain already
-- compares them. The expression index cannot be written in schema.prisma, so
-- it lives only here. The case-sensitive unique indexes of the schema stay:
-- they are implied by these ones and Prisma still expects them.
CREATE UNIQUE INDEX "funds_church_id_lower_name_key" ON "funds"("church_id", lower("name"));
CREATE UNIQUE INDEX "ministries_church_id_lower_name_key" ON "ministries"("church_id", lower("name"));
CREATE UNIQUE INDEX "line_items_church_id_lower_name_key" ON "line_items"("church_id", lower("name"));
