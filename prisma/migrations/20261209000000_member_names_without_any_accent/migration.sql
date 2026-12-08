-- The unique name of a member ignores every accent, as the domain's `fold`
-- does (#114): the translate() of 20261207100000_unique_member_names only knew
-- the lower case Spanish vowels and the ñ, so «João» and «Joao», or a letter
-- typed with a separate accent, could live side by side. The name is
-- decomposed (NFD), its combining accents removed and then put in lower case.
-- The expression cannot be written in schema.prisma, so it lives only here.
--
-- Nothing is renamed: if a church already has two names that are the same
-- under this rule, the index is not built and the migration fails. Production
-- was checked before (see the pull request). The new index is built before the
-- old one is dropped, so the names are never left without one. Row level
-- security is not touched.
CREATE UNIQUE INDEX "members_church_id_folded_name_key"
  ON "members"(
    "church_id",
    lower(regexp_replace(
      normalize(btrim(regexp_replace("name", '\s+', ' ', 'g')), NFD),
      '[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]', '', 'g'
    ))
  );

DROP INDEX "members_church_id_normalized_name_key";

ALTER INDEX "members_church_id_folded_name_key" RENAME TO "members_church_id_normalized_name_key";
