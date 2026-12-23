-- v2: "Biletlar" guruhi barqaror belgi bilan aniqlanadi. Faqat QO'SHUVCHI: yangi ustun (standart false).
ALTER TABLE "TestGroup" ADD COLUMN "isTickets" BOOLEAN NOT NULL DEFAULT false;

-- Bir martalik: hozirgacha nomi bo'yicha (bilet/билет) aniqlangan guruh(lar) belgilanadi —
-- import qat'iy rejimining avvalgi xatti-harakati saqlanadi. Keyin nom o'zgarsa ham belgi qoladi.
UPDATE "TestGroup" SET "isTickets" = true WHERE "deletedAt" IS NULL AND ("name" ~* 'bilet' OR "name" ~* 'билет');
