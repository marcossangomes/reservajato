-- CreateEnum
CREATE TYPE "claim_kind" AS ENUM ('CLAIM', 'REMOVAL');
CREATE TYPE "claim_channel" AS ENUM ('PHONE', 'EMAIL');

-- AlterTable: private registry data (never exposed by any endpoint)
ALTER TABLE "car_wash"
  ADD COLUMN "official_phone" TEXT,
  ADD COLUMN "official_email" TEXT,
  ADD COLUMN "cnpj" TEXT,
  ADD COLUMN "interest_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "source_inactive_at" TIMESTAMPTZ(3);

ALTER TABLE "car_wash" ADD CONSTRAINT "car_wash_cnpj_format" CHECK ("cnpj" IS NULL OR "cnpj" ~ '^[0-9]{14}$');

-- CreateIndex
CREATE INDEX "car_wash_cnpj_idx" ON "car_wash"("cnpj");

-- CreateTable
CREATE TABLE "car_wash_claim" (
    "id" TEXT NOT NULL,
    "car_wash_id" TEXT NOT NULL,
    "kind" "claim_kind" NOT NULL,
    "cnpj" TEXT NOT NULL,
    "channel" "claim_channel" NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sends_today" INTEGER NOT NULL DEFAULT 1,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "verified_at" TIMESTAMPTZ(3),
    "claim_token_hash" TEXT,
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_hash" TEXT,

    CONSTRAINT "car_wash_claim_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "car_wash_claim_claim_token_hash_key" ON "car_wash_claim"("claim_token_hash");
CREATE INDEX "car_wash_claim_car_wash_id_created_at_idx" ON "car_wash_claim"("car_wash_id", "created_at");

ALTER TABLE "car_wash_claim" ADD CONSTRAINT "car_wash_claim_car_wash_id_fkey"
  FOREIGN KEY ("car_wash_id") REFERENCES "car_wash"("id") ON DELETE CASCADE ON UPDATE CASCADE;
