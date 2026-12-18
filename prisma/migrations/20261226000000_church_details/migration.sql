-- CreateEnum
CREATE TYPE "ChurchStatus" AS ENUM ('PENDING', 'ACTIVE', 'WITHDRAWN');

-- AlterTable
-- Only additive: the churches that already exist stay ACTIVE through the
-- default, and the new details are empty until the treasurer fills them. The
-- previous version of the app inserts churches without these columns and
-- keeps working.
ALTER TABLE "churches"
  ADD COLUMN "status" "ChurchStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "nit" TEXT,
  ADD COLUMN "city" TEXT,
  ADD COLUMN "address" TEXT,
  ADD COLUMN "phone" TEXT,
  ADD COLUMN "email" TEXT,
  ADD COLUMN "representative" TEXT,
  ADD COLUMN "contact" TEXT,
  ADD COLUMN "activated_at" TIMESTAMPTZ(3),
  ADD COLUMN "withdrawn_at" TIMESTAMPTZ(3);
