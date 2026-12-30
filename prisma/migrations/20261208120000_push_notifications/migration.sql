-- CreateEnum
CREATE TYPE "notification_channel" AS ENUM ('WHATSAPP', 'PUSH');

-- CreateEnum
CREATE TYPE "push_platform" AS ENUM ('IOS', 'ANDROID');

-- AlterEnum
ALTER TYPE "notification_kind" ADD VALUE 'OWNER_NEW_BOOKING';
ALTER TYPE "notification_kind" ADD VALUE 'OWNER_BOOKING_CANCELLED';

-- DropIndex
DROP INDEX "notification_booking_id_kind_key";

-- AlterTable
ALTER TABLE "notification" ADD COLUMN "channel" "notification_channel" NOT NULL DEFAULT 'WHATSAPP';

-- CreateTable
CREATE TABLE "push_subscription" (
    "id" TEXT NOT NULL,
    "push_token" TEXT NOT NULL,
    "platform" "push_platform" NOT NULL,
    "booking_id" TEXT,
    "car_wash_id" TEXT,
    "owner_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabled_at" TIMESTAMPTZ(3),

    CONSTRAINT "push_subscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "push_subscription_booking_id_idx" ON "push_subscription"("booking_id");
CREATE INDEX "push_subscription_car_wash_id_idx" ON "push_subscription"("car_wash_id");
CREATE INDEX "push_subscription_owner_id_idx" ON "push_subscription"("owner_id");
CREATE UNIQUE INDEX "push_subscription_push_token_booking_id_key" ON "push_subscription"("push_token", "booking_id");
CREATE UNIQUE INDEX "push_subscription_push_token_car_wash_id_key" ON "push_subscription"("push_token", "car_wash_id");
CREATE UNIQUE INDEX "notification_booking_id_kind_channel_key" ON "notification"("booking_id", "kind", "channel");

-- AddForeignKey
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_car_wash_id_fkey" FOREIGN KEY ("car_wash_id") REFERENCES "car_wash"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owner"("id") ON DELETE CASCADE ON UPDATE CASCADE;
