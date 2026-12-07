-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "church_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "MembershipRole" NOT NULL DEFAULT 'PASTOR',
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_hash_key" ON "invitations"("token_hash");

-- CreateIndex
CREATE INDEX "invitations_church_id_created_at_idx" ON "invitations"("church_id", "created_at");

-- One invitation waiting per email and church: inviting again is "send again".
CREATE UNIQUE INDEX "invitations_one_pending_per_email" ON "invitations"("church_id", "email") WHERE "accepted_at" IS NULL;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_church_id_fkey" FOREIGN KEY ("church_id") REFERENCES "churches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- Forced row level security like every church table. The invited person has
-- no account yet, so the page of the link cannot name a church: it presents
-- the hash of the token in app.invitation_token and may read only the
-- invitation that matches it (SELECT only; every write runs inside a church).
-- ---------------------------------------------------------------------------

ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invitations" FORCE ROW LEVEL SECURITY;
CREATE POLICY church_isolation ON "invitations"
  USING (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid)
  WITH CHECK (church_id = NULLIF(current_setting('app.church_id', true), '')::uuid);
CREATE POLICY by_token ON "invitations" FOR SELECT
  USING (token_hash = NULLIF(current_setting('app.invitation_token', true), ''));
