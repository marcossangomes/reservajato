-- Shared official contact lookup (claim activation). Expressions must match src/server/claims/service.ts.
CREATE INDEX "car_wash_official_phone_norm_idx"
  ON "car_wash" ((regexp_replace("official_phone", '\D', '', 'g')))
  WHERE "official_phone" IS NOT NULL;
CREATE INDEX "car_wash_official_email_norm_idx"
  ON "car_wash" ((lower(btrim("official_email"))))
  WHERE "official_email" IS NOT NULL;
