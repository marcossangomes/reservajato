-- CreateEnum
CREATE TYPE "cancelled_by" AS ENUM ('OWNER', 'CUSTOMER');

-- AlterTable
ALTER TABLE "booking" ADD COLUMN     "cancelled_by" "cancelled_by";

-- AlterTable
ALTER TABLE "car_wash" ADD COLUMN     "auto_confirm_bookings" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "app_secret" (
    "name" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_secret_pkey" PRIMARY KEY ("name")
);
