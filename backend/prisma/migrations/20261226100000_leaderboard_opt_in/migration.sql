-- Bilimlar jangi: qatnashish ixtiyoriy (mijoz qarori, 2026-12-24).
-- Mavjud foydalanuvchilar (va kelajakdagi markaz o'quvchilari, eski yo'l, bot) — standart holatda yashirin;
-- faqat saytdagi yangi ro'yxatdan o'tish (oynada izoh ko'rsatiladi) ochiq qilib yaratadi (password-auth.service.ts).
-- Ustun v2 da qo'shilgan, production'da hali hech kim tanlov qilmagan — UPDATE hech kimning tanlovini bosmaydi.
ALTER TABLE "User" ALTER COLUMN "leaderboardHidden" SET DEFAULT true;
UPDATE "User" SET "leaderboardHidden" = true WHERE NOT "leaderboardHidden";
