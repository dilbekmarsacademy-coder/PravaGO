-- AlterEnum
ALTER TYPE "PaymentProvider" ADD VALUE 'CLICK';

-- CreateTable
CREATE TABLE "ClickTransaction" (
    "id" TEXT NOT NULL,
    "clickTransId" VARCHAR(32) NOT NULL,
    "prepareId" SERIAL NOT NULL,
    "orderId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "state" INTEGER NOT NULL,
    "confirmId" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ClickTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClickTransaction_clickTransId_key" ON "ClickTransaction"("clickTransId");

-- CreateIndex
CREATE UNIQUE INDEX "ClickTransaction_prepareId_key" ON "ClickTransaction"("prepareId");

-- CreateIndex
CREATE INDEX "ClickTransaction_orderId_idx" ON "ClickTransaction"("orderId");

-- AddForeignKey
ALTER TABLE "ClickTransaction" ADD CONSTRAINT "ClickTransaction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
