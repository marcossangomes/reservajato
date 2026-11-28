-- AlterEnum
ALTER TYPE "cancelled_by" ADD VALUE 'SYSTEM';

-- AlterEnum
ALTER TYPE "notification_kind" ADD VALUE 'BOOKING_EXPIRED';

-- AlterTable
ALTER TABLE "booking" ADD COLUMN     "pending_expires_at" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "booking_status_pending_expires_at_idx" ON "booking"("status", "pending_expires_at");
