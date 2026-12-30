-- CreateTable
CREATE TABLE "push_ticket" (
    "id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "push_token" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_ticket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "push_ticket_ticket_id_key" ON "push_ticket"("ticket_id");
CREATE INDEX "push_ticket_created_at_idx" ON "push_ticket"("created_at");
