-- Owner push devices are tied to the login session that registered them.
-- Existing owner devices have no session: drop them (they re-register on the next dashboard load).
DELETE FROM "push_subscription" WHERE "owner_id" IS NOT NULL;

ALTER TABLE "push_subscription" ADD COLUMN "session_id" TEXT;

CREATE INDEX "push_subscription_session_id_idx" ON "push_subscription"("session_id");

ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "session"("id") ON DELETE CASCADE ON UPDATE CASCADE;
