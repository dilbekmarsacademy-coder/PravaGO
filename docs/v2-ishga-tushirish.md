# v2 ni haqiqiy saytga chiqarish rejasi

> **Bajarildi, 2026-12-25.** v2 01:04–01:10 da, bot 10:17–10:19 da haqiqiy saytga chiqdi (main `2eb2c74`).
> - Belgilar yoqilgan, jarimalar yashirin, bot haqiqiy saytda (`SITE_URL=https://pravaishonch.uz`, www ga o'zi yo'naltiradi), sinov saytida bot tugmalari yo'q.
> - **P1002 hodisasi:** Prisma migratsiyasi pooler orqali ulanib, advisory qulfi (72707369) pooler ulanishida qolgan va keyingi deployni to'sgan.
>   Tuzatish: `directUrl = DATABASE_URL_UNPOOLED` (migratsiya pooler'siz); build ikkala URL bitta bazaga qarashini tekshiradi.
>   Tekshirish (faqat o'qish): `SELECT * FROM pg_locks WHERE locktype = 'advisory'` deploydan keyin bo'sh bo'lsin.
> - v2 dan oldingi deploylar: backend `dpl_4B65hHw2YpayEaDGUsDua2f1XQ7b`, frontend `dpl_D3tEH4SzMVusMeP2xSVMMvyBL5Pc`.

2026-12-24. **Faqat reja: hech narsa bajarilmagan.** Env qiymatlari yozilmaydi, faqat nomlar.
Chiqadigan kod: `feature/v2`; `origin/main` (dfcf9e7) uning ichida, shuning uchun fast-forward mumkin.

## 1. Qabul qilingan qarorlar (2026-12-24)

| # | Mavzu | Qaror | Kodda |
|---|---|---|---|
| 1 | Jarimalar | Haqiqiy saytda yashirin, sinovda ko'rinadi | `REFERENCE_FINES_ENABLED` production'ga qo'yilmaydi |
| 2 | Yo'l belgilari | 297 raqamdan 291 tasi lex.uz varaqlaridan alohida rasm qilib kesildi. Hozircha haqiqiy saytda yashirin | `REFERENCE_SIGNS_ENABLED` production'ga qo'yilmaydi |
| 3 | Bilimlar jangi | Mavjud foydalanuvchilar standart holatda ko'rinmaydi, sahifadagi "Reytingda qatnashish" bilan qo'shiladi. Yangi ro'yxatdan o'tganlarga oynada izoh chiqadi, ular ko'rinadi. Yashirin foydalanuvchi o'z o'rnini ko'radi | `User.leaderboardHidden` standart `true` |
| 4 | Telegram bot | Birinchi chiqarishda haqiqiy saytda o'chiq; parolni tiklashda faqat "Adminga bog'lanish". Sinov saytida yoqiladi (6-bo'lim) | `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED` production'ga qo'yilmaydi |
| 5 | Taklif (oferta) versiyasi | Yangi roziliklar `2026-12-24` bilan yoziladi, eskilari o'zgarmaydi | `OFFER_VERSION` |
| 6 | Eski sayt + yangi backend | Lokal brauzerda sinaldi, tuzatish talab qilmadi (4-bo'lim oxiri) | — |
| 7 | Parolsiz 19 kishi | Admin → Foydalanuvchilar → Yangi foydalanuvchilar → "Paroli yo'q" filtri; qatordagi "Parol berish" tugmasi | `GET /admin/users?password=none` |

**Rasmsiz qolgan 6 ta belgi** (saytda "—" va matn bilan ko'rinadi):

| Belgi | Sabab |
|---|---|
| 3.35 | 11 ta varaqning birortasida yo'q |
| 5.8.4, 5.8.6 | Matnda o'rta bo'lakning boshlanishi/tugashi, rasmlar esa teskarisini ko'rsatadi |
| 5.15.2, 5.15.3 | Yer usti/yer osti to'xtash joyi rasmlari nomiga zid |
| 5.15.4 | Rasm juda kichik va xira (~45 px) |

Kesish skripti: `backend/scripts/reference/sign-crops.mjs` (koordinatalar va sabablar shu yerda).

## 2. Migratsiyalar

Production'da oxirgi migratsiya `20261223120000_final_exam_access`. Undan keyin shu tartibda 7 tasi tushadi:

| Migratsiya | Nima qo'shadi |
|---|---|
| `20261223160000_test_group_tickets` | `TestGroup.isTickets`; nomida "bilet" bor guruhlar bir marta belgilanadi |
| `20261223170000_password_must_change` | `User.passwordMustChange` (standart `false`) |
| `20261223180000_mock_exam` | `MockExamAttempt`, `MockExamItem` |
| `20261224100000_v2_reports_referral_leaderboard` | `ExamReportedQuestion`, `Referral`, `LeaderboardStat`; `User`ga 3 ta ustun |
| `20261224120000_telegram_bot` | `TelegramUpdate`, `TelegramChat`, `TelegramLinkToken` |
| `20261225120000_leaderboard_all_tests` | `LeaderboardCredit`; `TopicTestAttempt`ga 2 ta ustun; reyting eski random testlardan to'ldiriladi |
| `20261226100000_leaderboard_opt_in` | `User.leaderboardHidden` standarti `true`; mavjud foydalanuvchilar ham `true` bo'ladi |

- Hammasi faqat qo'shuvchi: 9 ta jadval, 7 ta ustun. DROP va ustun turini o'zgartirish yo'q; mavjud yozuvlardan
  faqat `TestGroup.isTickets` va yangi `User.leaderboardHidden` to'ldiriladi (hech kimning tanlovi bosilmaydi: ustun yangi).
- Backend build'i ularni o'zi qo'llaydi (`scripts/vercel-build.mjs`: migratsiya, `nest build`, seed). Qo'lda ishga tushirilmaydi.
- Sinov bazasida boshidan o'tgan. Production hajmidagi bazada sinalmagan: oxirgi migratsiyaning to'ldirish qismi
  `RandomTestAttempt` hajmiga bog'liq.

## 3. Env nomlari

**Backend (`pravatayyor-backend`, Production).** Majburiy yangi env yo'q. Ixtiyoriy: `REGISTER_LIMIT_PER_IP_HOUR` (standart 100).
Birinchi chiqarishda **qo'yilmaydi**: `REFERENCE_SIGNS_ENABLED`, `REFERENCE_FINES_ENABLED` va botning 7 ta nomi (6-bo'lim).

**Frontend (`pravatayyor`, Production).** Majburiy yangi env yo'q. Ixtiyoriy: `NEXT_PUBLIC_QA_GROUP_URL`,
`NEXT_PUBLIC_V2_UPCOMING_SECTIONS`. `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED` hozircha qo'yilmaydi. `NEXT_PUBLIC_*` build paytida o'qiladi:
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
   Logda aynan 7 ta migratsiya. Xato chiqsa, 7-qadamga o'tilmaydi (8-bo'lim).
7. **Backend tekshiruvi.** Sessiyasiz `GET /collections` 401; loglarda 500 yo'q; 3-qadamdagi sonlar kamaymagan;
   hozirgi (eski) sayt yangi backend bilan ochiladi.
8. **Frontend** (foydalanuvchi bajaradi, alohida buyruq):
   `cd ~/dev/PravaGO-day1 && git push origin feature/v2:main`
   Fast-forward bo'lmasa, git o'zi rad etadi; `--force` ishlatilmaydi. Vercel saytni o'zi yig'adi.
9. **Sayt tekshiruvi.** Bosh sahifa 200, `/admin` 307, "SINOV SAYTI" yozuvi va `noindex` yo'q, konsolda xato yo'q.
   To'rt rol: obunasiz, Standart, Premium, markaz o'quvchisi. Sinov imtihoni 30 savol bilan boshlanadi.
   Savollar ro'yxati API'sida to'g'ri javob va kalit so'z yo'q. "Qoidalar va belgilar"da faqat qoidalar tabi;
   Bilimlar jangi ro'yxati bo'sh (hech kim hali qatnashishni yoqmagan); parolni tiklashda faqat admin. To'lov sahifasi avvalgidek ishlaydi.
10. **Kuzatuv.** Birinchi 2 soat va keyingi dushanba 22:00 resetidan so'ng: 5xx, 401 ko'payishi, `UserLoginAttempt`
    dagi `bad_credentials` va `rate_limited`, Neon yuklamasi.

Nega avval backend: yangi sayt yangi API'larga tayanadi, eski sayt ishlatadigan yo'llar esa v2 backend'da saqlangan.

**Eski sayt (main dfcf9e7) + v2 backend, lokal brauzer sinovi (2026-12-24), hammasi ishladi:** anonim sessiya;
ro'yxatdan o'tish; markaz kirishi (telefon + login + parol); to'lov so'rovi va admin tasdig'i; admin panelning 13 sahifasi;
"hammasini ochish"; mavzu testi, random test; yakuniy imtihon (o'tish va 3 xato bilan to'xtash); imtihonga shaxsiy ruxsat
va urinishlarni yangilash. Onlayn to'lov (Payme/Click) bu sinovga kirmagan. Tuzatish kerak bo'lmadi.

Backend chiqqan zahoti, sayt hali eski bo'lsa ham, sezilib turadigan ikki o'zgarish:
- Standart tarifda video o'rnida "Videodarslar Standart tarifida yo'q" chiqadi;
- obunasiz foydalanuvchi saqlangan savolga javob bersa, to'lov sahifasiga o'tadi.

Shuning uchun 6 va 8-qadam orasini qisqa tuting.

## 5. Foydalanuvchilar

Sonlar 2026-12-23 holati (487 ta); chiqarish kuni qayta sanaladi.

**Hozir kirib turganlar chiqib ketmaydi.** Token brauzerda o'sha joyda qoladi, `Session` jadvali va 365 kunlik muddat
o'zgarmaydi, domen ham o'sha. Migratsiyalar seanslarga tegmaydi. `passwordMustChange` hammada `false`.

| Guruh | Nima bo'ladi | Nima qilishi kerak |
|---|---|---|
| Markaz o'quvchilari (69, shundan 30 bloklangan) | Seansi davom etadi. Kirish oynasida login maydoni yo'q | Chiqib ketsa: **telefon + o'sha parol**. Yagona qurilma va bloklash avvalgidek |
| Parolsiz ro'yxatdan o'tganlar (19) | Shu qurilmada ishlayveradi. Chiqsa, qurilma almashtirsa yoki brauzerni tozalasa, kira olmaydi | Admin vaqtinchalik parol beradi; birinchi kirishda yangi parol qo'yadi. Bot haqiqiy saytda yoqilgach, bot orqali ham |
| Anonim (399) | Progressi qurilmada qoladi, lekin kabinet endi ro'yxatdan o'tishni so'raydi | Shu brauzerda ro'yxatdan o'tsa, progress saqlanadi. Mavjud akkauntga kirsa, anonim progress qo'shilmaydi |

19 kishi uchun tartib:
- Ro'yxat: chiqarishdan oldin 7-bo'limdagi so'rov, keyin admin paneldagi "Paroli yo'q" filtri. Oldindan xabar berish: "Saytdan chiqmang, parol olish uchun adminga yozing."
- Vaqtinchalik parol odam yozganda beriladi, hammaga oldindan emas: u **eski seanslarni yopadi**.
- Parolni berishdan oldin telefon egasi ekanini tekshirish. Parol admin sahifasida bir marta ko'rinadi.
- Saytda shu raqam bilan qayta ro'yxatdan o'tib bo'lmaydi: "Bu raqam bilan akkaunt bor" chiqadi. Bu ataylab qilingan himoya.

## 6. Telegram bot: sinovdan haqiqiy saytga ko'chirish

Birinchi chiqarishda haqiqiy saytda bot o'chiq. Bitta botda **bitta webhook** bo'ladi: haqiqiy saytga ulangan zahoti
sinov saytidagi bot ishlamay qoladi. Ikkalasi parallel kerak bo'lsa, sinov uchun alohida bot ochiladi.

Kerakli env (`pravatayyor-backend`, faqat Production):

| Nom | Turi | Izoh |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | maxfiy | Sinovdagi bilan bir xil bot |
| `TELEGRAM_WEBHOOK_SECRET` | maxfiy | **Yangi** tasodifiy qiymat, sinovnikidan boshqa |
| `TELEGRAM_CHANNEL_ID`, `TELEGRAM_GROUP_ID` | oddiy | Sinovdagi bilan bir xil |
| `TELEGRAM_CHANNEL_INVITE_URL`, `TELEGRAM_GROUP_INVITE_URL` | oddiy | Sinovdagi bilan bir xil |
| `SITE_URL` | oddiy | `https://www.pravaishonch.uz` (sinov manzili emas) |

Bittasi yo'q yoki noto'g'ri bo'lsa, bot o'chiq qoladi, sayt ishlayveradi. `STAGING` production'da yo'q, shuning uchun
xabarlardagi "🧪 SINOV" belgisi o'zi yo'qoladi.

Tartib (v2 barqarorlashgach; deploy va env'ni foydalanuvchi bajaradi):
1. Bot kanalda ham, guruhda ham admin ekanini tekshirish.
2. Yuqoridagi 7 ta env'ni qo'shish, keyin backend deploy. Sinov bot'i shu paytgacha ishlab turadi.
3. Webhookni ko'chirish (token va kalit alohida qatorlarda, stdin'dan yoki yashirin kiritiladi):
   `cd backend && npm run -s telegram:webhook -- set https://<haqiqiy backend manzili>`
4. Menyu va tavsifdan "SINOV" belgisini olish: `npm run -s telegram:profile -- asosiy`
5. `npm run -s telegram:webhook -- info`: manzil haqiqiy backend, xato yo'q. Botda `/start` javob bersin.
6. `pravatayyor` da `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED=true`, keyin frontend redeploy. Tugmalar shundagina paydo bo'ladi.
7. Sinov saytida `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED` ni olib tashlash va qayta deploy: aks holda tugmalar haqiqiy saytning botiga olib boradi.

Qaytarish: `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED` ni olib, frontend redeploy; `npm run -s telegram:webhook -- delete`. Akkauntlar va parollar saqlanadi.
Guruh supergroup'ga aylansa, ID'si o'zgaradi: `TELEGRAM_GROUP_ID` ni yangilash kerak.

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
-- Paroli yo'q ro'yxatdan o'tganlar (5-bo'lim)
SELECT COUNT(*) FROM "User" WHERE type = 'SELF' AND "registeredAt" IS NOT NULL AND "passwordHash" IS NULL;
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

## 9. Tayyorlik (2026-12-25)

- Backend e2e 515 o'tdi, 2 o'tkazib yuborildi; frontend 229 o'tdi; tsc va build toza.
- Kontent sinovda production bilan bir xil: 122 mavzu, 2722 savol, 8953 variant, 2 video.
- Backend test fayllarida 5 ta eski tip xatosi bor; build konfiguratsiyasida xato yo'q.
- Sinalmagan yoki tasdiqlanmagan: haqiqiy to'lov v2 da; production hajmidagi migratsiya; bot bilan jonli odam suhbati (sinov saytida ulangan, webhook ishlaydi).
- Sinov sayti 360 px da to'rt rolda (obunasiz, Standart, Premium, markaz) ko'rildi. Tuzatilgani: imtihon sarlavhasidagi
  "Testni yakunlash" ekrandan chiqib ketardi; test tugmalari chetga yopishardi; obunasizga "internetni tekshiring" deyilardi.
  Yakuniy ichki imtihonning savollar oynasi bu aylanishga kirmagan.

## 10. Kontentda mijoz hal qiladigan ishlar (production nusxasida, 2026-12-25)

| Topilgani | Taklif |
|---|---|
| **41-bilet ikki marta** (`new-44065f2031`, `new-5947be6737`): 20 ta savolning matni, variantlari, to'g'ri javobi va rasmi bir xil. Farqi: 5 savolda (1, 5, 8, 9, 18) kalit so'z, 20 tasida izoh matni | Izohi yaxshirog'ini qoldirib, ikkinchisini qoralamaga olish |
| **39-bilet yo'q** | Haqiqiy 39-biletni import qilish |
| **16-biletda 19 savol** (qolganlarida 20) | Tushib qolgan savolni qo'shish |
| **384 ta savol rasmining chetida pushti chiziq** (379 ta fayl; hammasi 36-66-biletlarda, asosan o'ng va pastda, 1-6 px) | Quyida |

Pushti chiziqni tuzatish: faqat topilgan chetdan "chiziq + 2 px" (ko'pi bilan 8 px) qirqib, yangi fayl yaratish. Asl fayllar
saqlanadi, kichik nusxalar qayta yasaladi. Nusxalarda quruq sinovda 384 tadan 377 tasi toza chiqdi, 7 tasi qo'lda ko'riladi.
Rasmlar hozircha o'zgartirilmagan.

Admin → Yangi testlar → Biletlar guruhida takror va yetishmayotgan raqamlar endi ogohlantirish bo'lib chiqadi.
