-- v2: admin bergan vaqtinchalik parol bilan kirgach yangi parol majburiy. Faqat QO'SHUVCHI: yangi ustun (standart false).
-- Mavjud foydalanuvchilarga ta'sir qilmaydi — bayroq faqat keyingi "Vaqtinchalik parol berish"da yoqiladi.
ALTER TABLE "User" ADD COLUMN "passwordMustChange" BOOLEAN NOT NULL DEFAULT false;
