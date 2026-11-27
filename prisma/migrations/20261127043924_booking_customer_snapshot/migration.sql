/*
  Warnings:

  - Added the required column `customer_name` to the `booking` table without a default value. This is not possible if the table is not empty.
  - Added the required column `customer_whatsapp` to the `booking` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "booking" DROP CONSTRAINT "booking_customer_id_fkey";

-- AlterTable
ALTER TABLE "booking" ADD COLUMN     "anonymized_at" TIMESTAMPTZ(3),
ADD COLUMN     "customer_name" TEXT,
ADD COLUMN     "customer_whatsapp" TEXT,
ALTER COLUMN "customer_id" DROP NOT NULL;

-- Backfill the snapshot from the current customer row, then make the columns required.
UPDATE "booking" b
SET "customer_name" = c."name", "customer_whatsapp" = c."whatsapp"
FROM "customer" c
WHERE b."customer_id" = c."id";

ALTER TABLE "booking" ALTER COLUMN "customer_name" SET NOT NULL,
ALTER COLUMN "customer_whatsapp" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "booking" ADD CONSTRAINT "booking_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
