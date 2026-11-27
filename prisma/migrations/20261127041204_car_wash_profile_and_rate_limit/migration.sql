-- AlterTable
ALTER TABLE "car_wash" ADD COLUMN     "about" TEXT,
ADD COLUMN     "address_line" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "instagram" TEXT,
ADD COLUMN     "neighborhood" TEXT,
ADD COLUMN     "state" TEXT;

-- CreateTable
CREATE TABLE "rate_limit_hit" (
    "id" TEXT NOT NULL,
    "bucket" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_limit_hit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rate_limit_hit_bucket_created_at_idx" ON "rate_limit_hit"("bucket", "created_at");

-- CreateIndex
CREATE INDEX "rate_limit_hit_created_at_idx" ON "rate_limit_hit"("created_at");
