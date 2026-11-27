-- AlterTable
ALTER TABLE "booking" ADD COLUMN     "whatsapp_opt_in_at" TIMESTAMPTZ(3),
ADD COLUMN     "whatsapp_opt_out_at" TIMESTAMPTZ(3);
