-- Remove rows that violate the new invariants (none expected).
DELETE FROM "push_subscription"
WHERE ("booking_id" IS NULL) = ("car_wash_id" IS NULL)
   OR ("car_wash_id" IS NOT NULL AND "session_id" IS NULL);

-- Exactly one target; owner rows must be tied to a session.
ALTER TABLE "push_subscription"
  ADD CONSTRAINT "push_subscription_single_target_check"
  CHECK (("booking_id" IS NULL) <> ("car_wash_id" IS NULL)),
  ADD CONSTRAINT "push_subscription_owner_session_check"
  CHECK ("car_wash_id" IS NULL OR "session_id" IS NOT NULL);
