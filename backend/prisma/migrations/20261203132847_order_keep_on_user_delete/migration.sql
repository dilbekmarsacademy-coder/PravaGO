-- Foydalanuvchi o'chirilganda onlayn buyurtmalar (va ular orqali Payme/Click tranzaksiyalari)
-- o'chmasin: Order.userId nullable, FK ON DELETE SET NULL; o'chirishda ism/telefon nusxasi.
-- Faqat ustun qo'shish va NOT NULL'ni olib tashlash — mavjud qatorlar o'zgarmaydi.

-- DropForeignKey
ALTER TABLE "Order" DROP CONSTRAINT "Order_userId_fkey";

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "customerName" VARCHAR(200),
ADD COLUMN     "customerPhone" VARCHAR(32),
ADD COLUMN     "formerUserId" TEXT,
ALTER COLUMN "userId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
