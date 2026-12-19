CREATE TYPE "LegalTextType" AS ENUM ('TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE');

ALTER TABLE "privacy_acceptances"
  ADD COLUMN "text_type" "LegalTextType",
  ADD COLUMN "text_version" TEXT,
  ADD COLUMN "represents_church" BOOLEAN NOT NULL DEFAULT false;
