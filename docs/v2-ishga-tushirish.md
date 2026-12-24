# v2 ni haqiqiy saytga chiqarish rejasi

2026-12-24. **Faqat reja: hech narsa bajarilmagan.** Env qiymatlari yozilmaydi, faqat nomlar.
Chiqadigan kod: `feature/v2`; `origin/main` (dfcf9e7) uning ichida, shuning uchun fast-forward mumkin.

## 1. Chiqarishdan oldin kerakli qarorlar

| # | Savol | Tavsiya |
|---|---|---|
| 1 | Jarimalar tabi mijoz tomonidan tekshirildimi? | Tekshirilmaguncha yashirin (`REFERENCE_FINES_ENABLED` qo'yilmaydi) |
| 2 | Yo'l belgilari: lex.uz da alohida belgi rasmi yo'q, faqat 11 ta umumiy varaq | Mijoz ko'rib rozi bo'lsa, `REFERENCE_SIGNS_ENABLED=true` |
| 3 | Bilimlar jangi: eski random testlar hisobiga mavjud foydalanuvchilar ommaviy reytingda **darhol** ko'rinadi (ism va familiya bosh harfi). O'chirish profilda | Mijozdan rozilik olish yoki oldindan ogohlantirish |
| 4 | Telegram bot shu chiqarishda yoqiladimi? | Alohida, sayt barqarorlashgach (6-bo'lim) |
| 5 | Ofertaning sahifadagi sanasi 24-dekabr, lekin rozilik bilan bazaga `OFFER_VERSION = 2026-11-09` yoziladi (`backend/src/common/registration.ts`) | Chiqarishdan oldin yangi sanaga o'zgartirish |

## 2. Migratsiyalar

Production'da oxirgi migratsiya `20261223120000_final_exam_access`. Undan keyin shu tartibda 6 tasi tushadi:

| Migratsiya | Nima qo'shadi |
|---|---|
| `20261223160000_test_group_tickets` | `TestGroup.isTickets`; nomida "bilet" bor guruhlar bir marta belgilanadi |
| `20261223170000_password_must_change` | `User.passwordMustChange` (standart `false`) |
| `20261223180000_mock_exam` | `MockExamAttempt`, `MockExamItem` |
| `20261224100000_v2_reports_referral_leaderboard` | `ExamReportedQuestion`, `Referral`, `LeaderboardStat`; `User`ga 3 ta ustun |
| `20261224120000_telegram_bot` | `TelegramUpdate`, `TelegramChat`, `TelegramLinkToken` |
| `20261225120000_leaderboard_all_tests` | `LeaderboardCredit`; `TopicTestAttempt`ga 2 ta ustun; reyting eski random testlardan to'ldiriladi |

- Hammasi faqat qo'shuvchi: 9 ta jadval, 7 ta ustun. DROP va ustun turini o'zgartirish yo'q; mavjud yozuvlardan
  faqat `TestGroup.isTickets` to'ldiriladi.
- Backend build'i ularni o'zi qo'llaydi (`scripts/vercel-build.mjs`: migratsiya, `nest build`, seed). Qo'lda ishga tushirilmaydi.
- Sinov bazasida boshidan o'tgan. Production hajmidagi bazada sinalmagan: oxirgi migratsiyaning to'ldirish qismi
  `RandomTestAttempt` hajmiga bog'liq.

## 3. Env nomlari

**Backend (`pravatayyor-backend`, Production).** Majburiy yangi env yo'q. Ixtiyoriy: `REFERENCE_SIGNS_ENABLED`,
`REFERENCE_FINES_ENABLED`, `REGISTER_LIMIT_PER_IP_HOUR` (standart 100), bot uchun 7 ta nom (6-bo'lim).

**Frontend (`pravatayyor`, Production).** Majburiy yangi env yo'q. Ixtiyoriy: `NEXT_PUBLIC_QA_GROUP_URL`,
`NEXT_PUBLIC_TELEGRAM_BOT_ENABLED`, `NEXT_PUBLIC_V2_UPCOMING_SECTIONS`. `NEXT_PUBLIC_*` build paytida o'qiladi:
o'zgartirilsa, qayta deploy kerak.

**Production'ga hech qachon qo'yilmaydi:** `STAGING`, `NEXT_PUBLIC_STAGING` (to'lovni o'chiradi va saytni qidiruvdan
yopadi), `STAGING_*`, `TELEGRAM_API_BASE`. 2026-12-24 da env nomlari ro'yxatida ular yo'q edi.

`TESTER_RESET_ON_DEPLOY` production'da bor. U bir martalik kalit bilan himoyalangan, lekin endi kerak bo'lmasa,
chiqarishdan oldin olib tashlash ma'qul.

## 4. Chiqarish tartibi

**Vaqt:** seshanba–payshanba, ertalab. Yakuniy imtihon oynasi (shanba 01:00 – dushanba 22:00) va reset vaqtlari
(shanba 01:00, dushanba 22:00) dan uzoq bo'lsin.

1. **Holat.** `git fetch`; `git merge-base --is-ancestor origin/main feature/v2` muvaffaqiyatli bo'lsin. main oldinga
   ketgan bo'lsa: avval v2 ga merge, testlar, sinov sayti, keyin shu ro'yxat boshidan.
2. **Zaxira.** Neon'da main branch snapshot va PG18 `pg_dump -Fc` →
   `~/PravaTayyor-backups/prod-before-v2-<sana>.dump`; `pg_restore -l` bilan o'qilishini tekshirish.
3. **Sonlar (faqat o'qish)** — 7-bo'limdagi so'rovlar, natijani yozib qo'yish.
4. **Oldingi deploy manzillari.** Ikkala loyihada `vercel ls --prod`, eng yuqoridagisini yozib qo'yish (qaytarish uchun).
5. **Parolsizlarga xabar** (5-bo'lim) — chiqarishdan oldin.
6. **Backend** (foydalanuvchi bajaradi). `~/dev/PravaGO-day1/backend/.vercel/project.json` da loyiha aynan
   `pravatayyor-backend` bo'lsin, ish daraxti toza bo'lsin:
   `cd ~/dev/PravaGO-day1/backend && vercel deploy --prod`
   Logda aynan 6 ta migratsiya. Xato chiqsa, 7-qadamga o'tilmaydi (8-bo'lim).
7. **Backend tekshiruvi.** Sessiyasiz `GET /collections` 401; loglarda 500 yo'q; 3-qadamdagi sonlar kamaymagan;
   hozirgi (eski) sayt yangi backend bilan ochiladi.
8. **Frontend** (foydalanuvchi bajaradi, alohida buyruq):
   `cd ~/dev/PravaGO-day1 && git push origin feature/v2:main`
   Fast-forward bo'lmasa, git o'zi rad etadi; `--force` ishlatilmaydi. Vercel saytni o'zi yig'adi.
9. **Sayt tekshiruvi.** Bosh sahifa 200, `/admin` 307, "SINOV SAYTI" yozuvi va `noindex` yo'q, konsolda xato yo'q.
   To'rt rol: obunasiz, Standart, Premium, markaz o'quvchisi. Sinov imtihoni 30 savol bilan boshlanadi.
   Savollar ro'yxati API'sida to'g'ri javob va kalit so'z yo'q. To'lov sahifasi avvalgidek ishlaydi.
10. **Kuzatuv.** Birinchi 2 soat va keyingi dushanba 22:00 resetidan so'ng: 5xx, 401 ko'payishi, `UserLoginAttempt`
    dagi `bad_credentials` va `rate_limited`, Neon yuklamasi.

Nega avval backend: yangi sayt yangi API'larga tayanadi, eski sayt ishlatadigan yo'llar esa v2 backend'da saqlangan.
Bu koddan tekshirilgan, lekin **eski sayt + yangi backend juftligi brauzerda sinalmagan**; 7-qadam shuni yopadi.
6 va 8-qadam orasini qisqa tuting: Standart tarifda video va obunasizga saqlangan savollar javobi backend'da darhol yopiladi.

## 5. Foydalanuvchilar

Sonlar 2026-12-23 holati (487 ta); chiqarish kuni qayta sanaladi.

**Hozir kirib turganlar chiqib ketmaydi.** Token brauzerda o'sha joyda qoladi, `Session` jadvali va 365 kunlik muddat
o'zgarmaydi, domen ham o'sha. Migratsiyalar seanslarga tegmaydi. `passwordMustChange` hammada `false`.

| Guruh | Nima bo'ladi | Nima qilishi kerak |
|---|---|---|
| Markaz o'quvchilari (69, shundan 30 bloklangan) | Seansi davom etadi. Kirish oynasida login maydoni yo'q | Chiqib ketsa: **telefon + o'sha parol**. Yagona qurilma va bloklash avvalgidek |
| Parolsiz ro'yxatdan o'tganlar (19) | Shu qurilmada ishlayveradi. Chiqsa, qurilma almashtirsa yoki brauzerni tozalasa, kira olmaydi | Admin vaqtinchalik parol beradi; birinchi kirishda yangi parol qo'yadi. Bot yoqilgach, bot orqali ham |
| Anonim (399) | Progressi qurilmada qoladi, lekin kabinet endi ro'yxatdan o'tishni so'raydi | Shu brauzerda ro'yxatdan o'tsa, progress saqlanadi. Mavjud akkauntga kirsa, anonim progress qo'shilmaydi |

19 kishi uchun tartib:
- Ro'yxatini chiqarishdan oldin olish va xabar berish: "Saytdan chiqmang, parol olish uchun adminga yozing."
- Vaqtinchalik parol odam yozganda beriladi, hammaga oldindan emas: u **eski seanslarni yopadi**.
- Parolni berishdan oldin telefon egasi ekanini tekshirish. Parol admin sahifasida bir marta ko'rinadi.
- Saytda shu raqam bilan qayta ro'yxatdan o'tib bo'lmaydi: "Bu raqam bilan akkaunt bor" chiqadi. Bu ataylab qilingan himoya.

## 6. Telegram bot (keyin, alohida)

Kerakli env: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_CHANNEL_ID`, `TELEGRAM_GROUP_ID`,
`TELEGRAM_CHANNEL_INVITE_URL`, `TELEGRAM_GROUP_INVITE_URL`, `SITE_URL`. Bittasi yo'q bo'lsa, bot o'chiq, sayt ishlayveradi.
Tartib: backend env → backend deploy → webhook → `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED=true` → frontend redeploy.
Bitta botda bitta webhook bo'ladi. Batafsil: `docs/v2-tahlil.md`, "6-bosqich".

## 7. Oldin va keyin solishtiriladigan sonlar (faqat o'qish)

```sql
BEGIN READ ONLY;
SELECT type, COUNT(*) AS jami, COUNT("registeredAt") AS royxatdan, COUNT("passwordHash") AS parolli FROM "User" GROUP BY type;
SELECT COUNT(*) FROM "Session" WHERE "expiresAt" > now();
SELECT COUNT(*) FROM "Order" WHERE status = 'PAID';
SELECT COUNT(*) FROM "FinalExamAttempt";
SELECT COUNT(*) FROM "Certificate";
SELECT COUNT(*) FROM "Question" WHERE "deletedAt" IS NULL;
SELECT COUNT(*) FROM "RandomTestAttempt";
-- Yangi kirish oynasi raqamni +998XXXXXXXXX ko'rinishida qidiradi: natija 0 bo'lishi kerak
SELECT COUNT(*) FROM "User" WHERE phone IS NOT NULL AND phone !~ '^\+998[0-9]{9}$';
ROLLBACK;
```

## 8. Orqaga qaytarish

Migratsiyalar faqat qo'shuvchi, shuning uchun **kod qaytarilganda baza tiklanmaydi**: eski kod yangi jadval va
ustunlarga murojaat qilmaydi.

| Holat | Harakat |
|---|---|
| Migratsiya xato berdi | Deploy yakunlanmaydi, eski backend ishlayveradi. Xatoni o'qish, `_prisma_migrations` ni ko'rish; bazani shoshilib tuzatmaslik, main'ga push qilmaslik |
| Backend buzildi, sayt hali eski | Backend: `vercel rollback <4-qadamdagi manzil>` |
| Sayt buzildi, backend sog'lom | Faqat frontend: `vercel rollback <4-qadamdagi manzil>` |
| Ikkalasi | **Avval frontend, keyin backend** (yangi sayt eski backend bilan ishlamaydi) |
| Ma'lumot buzildi | `SITE_MAINTENANCE=true` va qayta deploy (backend va frontend), keyin snapshot'dan tiklash qarori. Tiklash undan keyingi ro'yxatdan o'tish, to'lov va natijalarni yo'qotadi — oxirgi chora |

- 2026-12-24 dagi deploylar (chiqarish kuni qayta olinadi): backend `pravatayyor-backend-hdu4dclwf`, frontend `pravatayyor-kb25vwqbi`.
- Frontend qaytarilgach, main'da ham `git revert` qilinadi; aks holda keyingi push v2 ni yana chiqaradi.
  Rollback'dan keyin Vercel yangi deploylarni domenga o'zi ulamasligi mumkin: `vercel promote` kerak bo'ladi.
- Qaytarishning narxi: v2 da telefon + parol bilan ro'yxatdan o'tganlar eski saytda seansi bor qurilmada qoladi, lekin
  chiqsa, qayta kira olmaydi (eski saytda ular uchun parol oynasi yo'q). Sinov imtihoni, referal va reyting bazada
  saqlanadi, faqat ko'rinmaydi.

## 9. Tayyorlik (2026-12-24)

- 83fceab da: e2e 513 o'tdi, 2 o'tkazib yuborildi; frontend 227 o'tdi; tsc va build toza.
- Sinov sayti 83fceab da; kontent production bilan bir xil: 122 mavzu, 2722 savol, 8953 variant, 2 video.
- Backend test fayllarida 5 ta tip xatosi bor; build konfiguratsiyasida xato yo'q.
- Sinalmagan yoki tasdiqlanmagan: Telegram bot haqiqiy token bilan; haqiqiy to'lov v2 da; production hajmidagi migratsiya.
