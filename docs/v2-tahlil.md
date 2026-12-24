# PravaIshonch v2 — tahlil

Sana: 2026-12-23. Branch: `feature/v2` (`main` e51addd dan). Talablar: `docs/v2-talablar.md` (bandlar raqami shu yerdagi bilan bir xil).

Bu hujjat faqat tahlil: ilova kodi o'zgartirilmagan, migratsiya yozilmagan, production bazaga hech narsa yozilmagan.
Production sonlari faqat o'qish rejimida (`default_transaction_read_only=on`) olingan **jami sonlar**; shaxsiy ma'lumot chiqarilmagan.
Env qiymatlari ko'rilmagan — faqat o'zgaruvchi nomlari va qaysi muhitga tegishliligi (`vercel env ls`).

---

## A) Kirish, ro'yxatdan o'tish va seans oqimi

### Hozirgi oqim

**Oddiy foydalanuvchi (`User.type = SELF`) — "anonim qurilma" modeli:**
- Frontend birinchi so'rovda `POST /auth/session` chaqiradi (`backend/src/auth/auth.controller.ts`, `AuthService.createAnonymousSession` — `backend/src/auth/auth.service.ts`). Har qurilmaga yangi `User` + `Session` yaratiladi.
- Token `localStorage`dagi `pt_session_token`da (`src/lib/api/session.ts`), `Authorization: Bearer` bilan yuboriladi. Sessiya muddati 365 kun.
- "Kursga yozilish" (`src/components/home/EnrollButton.tsx`, `RegisterModal/`) → `POST /me/register` (`backend/src/account/account.service.ts` → `register`): ism, familiya, yosh, telefon, imtihon holati, rozilik **shu qurilma foydalanuvchisiga** yoziladi.
- **Parol yo'q.** Boshqa qurilmadan shu akkauntga kirib bo'lmaydi: raqam boshqa akkauntda bo'lsa 409 `PHONE_TAKEN` ("administratorga murojaat qiling").
- Ro'yxatdan o'tishga IP limiti: `registrationIp` + `registrationsPerIpPerHour()` (`backend/src/common/registration.ts`).
- Domen ko'chishi uchun bir martalik kod: `POST /auth/transfer-code` / `transfer-exchange` (`backend/src/auth/transfer.service.ts`, jadval `SessionTransferCode`).

**Markaz o'quvchisi (`User.type = CENTER`):**
- Admin yaratadi (`/admin/students`, `backend/src/admin/students/students.service.ts`); parol argon2id (`@node-rs/argon2`, `backend/src/admin/password.ts`).
- Kirish: "Men shu yerda o'qiyman" (`src/components/home/CenterLoginModal.tsx`) → `POST /auth/center/login` — **telefon + login + parol** (`backend/src/auth/center-auth.service.ts`).
- Yagona faol qurilma: `User.activeSessionId`; boshqa sessiyalar 401 `SESSION_REPLACED` (`backend/src/auth/session.middleware.ts`). Frontend `CenterSessionWatcher` ~45 s da `GET /auth/check`.
- Xato urinishlar hisobi DB'da: `UserLoginAttempt` (login bo'yicha 5, IP bo'yicha 20 / 15 daqiqa).
- Kurs huquqi to'lov o'rniga `centerAccess` (`backend/src/access/access.service.ts`).

**Umumiy:** `SessionMiddleware` har so'rovda tokenni tekshiradi; `siteAccessBlocked` → 403 `SITE_CLOSED`, `isActive=false` → 401. Admin kirishi alohida (`/admin/login`, `AdminSession`, cookie `__Host-pt_admin`) — v2 unga tegmaydi.

### Production sonlari (faqat o'qish, 2026-12-23)

| Ko'rsatkich | Soni |
|---|---|
| Jami foydalanuvchi | 487 |
| SELF | 418 |
| — ro'yxatdan o'tgan (telefon bor) | 19 |
| — telefon SMS bilan tasdiqlangan | 0 |
| — paroli bor | **0** |
| — anonim (ro'yxatdan o'tmagan) | 399 |
| — anonim, lekin biror faolligi bor (test, saqlangan, video, random) | 1 |
| — ro'yxatdan o'tgan va javob logi bor | 0 |
| — PAID buyurtmasi bor | 2 |
| CENTER | 69 |
| — telefon + login + parol bor | 69 / 69 / 69 |
| — sayt yopilgan (`siteAccessBlocked`) | 30 |
| — oxirgi 7 kunda faol | 38 |
| Telefon formati `+998XXXXXXXXX` emas | 0 |
| Oxirgi 9 raqami bo'yicha takror telefonlar | 0 |
| Faol (muddati tugamagan) sessiyalar | 3644 (CENTER 3235, SELF 410) |
| Qo'lda tasdiqlangan to'lov (`paymentStatus=PAID`) | 0 |
| Amaldagi onlayn obuna (muddatli / muddatsiz) | 0 / 0 |
| Subscription yozuvlari (hammasi STANDART_7, muddati o'tgan) | 5 |
| Buyurtmalar: PAID / PENDING / CANCELLED | 3 / 8 / 3 |
| `examStatus`: first-time / failed-before / bo'sh | 16 / 2 / 469 |

**Xulosa:** amalda faol foydalanuvchilar — markaz o'quvchilari. SELF'larning hech birida parol yo'q, hozir hech birida amaldagi obuna yo'q.

### Yangi kirishga ko'chirish yo'li
- **Yagona kirish: telefon + parol** (`POST /auth/login`). `User.passwordHash` ustuni allaqachon bor — SELF uchun ham ishlatiladi, migratsiya shart emas.
- **CENTER (69):** telefon va parol bor → yangi oynadan shu telefon + parol bilan kira oladi. `login` maydoni so'ralmaydi (ustun qoladi, ma'lumot o'chmaydi). Yagona qurilma qoidasi va `centerAccess` saqlanadimi — **qaror kerak** (pastda).
- **SELF ro'yxatdan o'tgan (19):** paroli yo'q. Yo'llar: (a) Telegram bot orqali tiklash (bot telefonni contact bilan tasdiqlaydi → parol qo'yiladi); (b) admin qo'lda parol qo'yadi (CENTER uchun `POST admin/students/:id/password` bor — SELF'ga kengaytiriladi). Ularning eski qurilmadagi sessiyasi ishlashda davom etadi, shu sabab hech kim darhol chiqib ketmaydi.
- **Anonim (399):** v2'da kabinet faqat kirgandan keyin. Faolligi bor anonim akkaunt 1 ta — ko'chirish kerak emas (qaror bilan tasdiqlang). Anonim sessiyalarni o'chirmaymiz — ular shunchaki ishlatilmay qoladi.
- **Takror telefonlar:** `User.phone` UNIQUE, 0 takror (9 raqam bo'yicha ham). Ro'yxatdan o'tishda raqam band bo'lsa (SELF yoki CENTER) → 409 + "Akkauntga kirish" (talab 2).
- **Ma'lumot yo'qolmaydi:** progress, to'lovlar va natijalar `userId`ga bog'langan; akkaunt ID'si o'zgarmaydi, faqat kirish usuli qo'shiladi.

---

## B) Tarif va obuna tekshiruvi

**Yagona manba:** `computeCourseAccess` / `computeVideoAccess` va `AccessService` (`backend/src/access/access.service.ts`):
- SELF: `PAYMENT_ENFORCED=true` bo'lsa — `paymentStatus=PAID` yoki `subscriptionUnlimited` yoki `subscriptionUntil > now`.
- CENTER: `centerAccess`.
- Onlayn Standart — videosiz (`VIDEO_NOT_INCLUDED`).
- Obuna `Subscription`dan hisoblanadi (`backend/src/payments/orders.service.ts`); tariflar `backend/src/payments/tariffs.ts`.

**Tekshiruv bor (403 `PAYMENT_REQUIRED`):**
- `LessonsService.assertTopicUnlocked` (`backend/src/lessons/lessons.service.ts`) orqali: `GET /topics/:slug/questions`, `POST /topics/:slug/attempts`, `POST /questions/:id/check-answer`, `topics/:slug/keywords*` (4 ta).
- `GET /lessons/:id/video` (`assertVideoAccess`).
- `GET /collections`, `GET /collections/groups` (`backend/src/collections/collections.controller.ts`) — **biletlar ro'yxati ham yopiq**.
- `random-tests/*` (6 joy) va `final-exam/*` (11 joy) — servis ichida.

**Tekshiruvsiz (faqat `AuthGuard`):**
- `GET /saved`, `GET /saved/practice`, `GET /saved/ids`, `GET /saved/count`, `POST/PATCH/DELETE /saved` (`backend/src/saved/`). `GET /saved` to'g'ri javob va kalit so'zni qaytaradi — obunasi tugagan foydalanuvchi saqlagan savollarining javoblarini ko'raveradi. v2 qaroriga ko'ra yopiladi yoki ochiq qoladi.
- `GET /topics/ready-counts` (faqat sonlar), `GET /attempts`, `GET /attempts/passed-before`, `GET/POST /me/insight` (o'z ma'lumoti) — xavfsiz.
- `GET /payments/tariffs` — ataylab ommaviy.

**v2 uchun o'zgarish (talab 6):**
- `GET /collections*` — ro'yxat obunasiz ochiladi (savol soni, nom), savollar `assertTopicUnlocked` bilan yopiq qoladi (javob 403 `PAYMENT_REQUIRED` → frontend "obuna kerak" + `/tariflar`).
- Mavzu testlari va random test — hozirgidek backendda yopiq.
- Yangi "Imtihon topshirish" — alohida qoida: bepul N marta, keyin obuna.

---

## C) Qayta foydalanish mumkin bo'lgan qismlar

| Mavjud | Joyi | v2'da |
|---|---|---|
| `RandomTestAttempt/Answer` — server vaqti (60 s/savol), `optionOrder`, baholash | `backend/src/random-tests/` | "Imtihon topshirish" uchun asos (tanlash, vaqt, baholash). Lekin javobda darhol `correctOptionId` + izoh qaytadi va **haftalik reset arxivlaydi** → imtihon uchun alohida jadval kerak (talab 7, 14). |
| `FinalExamAttempt` — server vaqti, haftalik resetga kirmaydi | `backend/src/final-exam/` | Obunachilar uchun saqlanadi (talab 6). Uning "darhol natija + 3 xato" qoidasi imtihon rejimiga mos emas. |
| `AnswerLog` | — | Haftalik reset arxivlaydi → "Mening xato savollarim" uchun **yaroqsiz**, alohida `UserMistake` kerak. |
| `SavedQuestion` | `backend/src/saved/` | "Sevimli savollar" hisoblagichi (resetga kirmaydi). |
| `Session` (`userAgent`, `createdAt`, `lastSeenAt`) | — | Profildagi faol seanslar ro'yxati va "chiqarib yuborish". |
| `UserLoginAttempt` | — | SELF login/ro'yxatdan o'tish uchun DB asosidagi rate limit. |
| `SessionTransferCode` (hash, muddat, bir martalik) | `backend/src/auth/transfer.service.ts` | Telegram botdan kabinetga bir martalik havola uchun shu naqsh. |
| `AppSetting` (key → JSON), hozir 0 qator | — | Sozlamalar: admin Telegram havolasi, bepul imtihon soni, guruh/kanal havolalari. |
| `StorageObject` + `backend/src/storage/` | — | Avatar yuklash. |
| `WeeklyResultArchive` va reset | `backend/src/weekly-reset/weekly-reset.service.ts` | O'zgarmaydi. Yangi jadvallar reset ro'yxatiga **qo'shilmaydi** — talab 14 shunday bajariladi. |
| Payme/Click, `Order`, `Payment` | `backend/src/payments/` | O'zgarmaydi; "To'lov tarixi" `Order` (+ eski qo'lda `Payment`) dan o'qiladi. |
| Tun/kun rejimi (`html.dark`, `src/app/layout.tsx`), 3 til (`src/lib/i18n`) | — | Kabinetga ko'chiriladi. |
| `examStatus` — `first-time`/`failed-before`/`license-revoked` | `backend/src/common/prices.ts` | Talab 2 dagi uchta holat allaqachon bor. |

**Haftalik reset nimaga tegadi** (`weekly-reset.service.ts` sarlavha izohi): `TopicTestAttempt`, tugallangan `RandomTestAttempt`, `AnswerLog`, `AiStudentInsight`, `LessonProgress`, `KeywordReview`, `TopicKeywordsView`. **Tegmaydi:** akkaunt, to'lov, saqlanganlar, yakuniy imtihon, sertifikatlar.

---

## D) Talablar bo'yicha holat

Belgilar: ✅ tayyor · 🟡 qisman · ❌ yo'q. Prisma o'zgarishlari faqat **qo'shuvchi** (yangi jadval / nullable ustun / yangi indeks).

| # | Talab | Holat | Prisma (qo'shuvchi) | Backend | Frontend |
|---|---|---|---|---|---|
| 1 | Bosh sahifa: Kirish / Boshlash, yagona kirish oynasi | 🟡 bosh sahifa bor, kirish oynasi yo'q | — | `POST /auth/login` | `src/components/home/{Header,Hero,FinalCta,Pricing}.tsx`, yangi `AuthModal`; `EnrollButton`, `CenterLoginModal` olib tashlanadi |
| 2 | Ro'yxatdan o'tish (parol, holat, rozilik, rate limit) | 🟡 `POST /me/register` bor, parolsiz | yo'q (`passwordHash` bor). Ixtiyoriy: `User.passwordChangedAt` | `POST /auth/register` (user + sessiya), parol qoidasi, DB rate limit (IP + telefon) | `AuthModal` (ro'yxatdan o'tish tabi), "raqam band" holati |
| 3 | Parolni unutdingizmi | ❌ | — (`AppSetting`) | `GET /meta/contacts` (sozlamadan) | `AuthModal` ichida |
| 4 | Telegram bot | ❌ | `User.telegramUserId BigInt? @unique`; `TelegramBotState` (chatId, qadam, JSON, `updatedAt`); `TelegramLoginToken` (hash, userId, expiresAt, usedAt) | `POST /telegram/webhook` (`X-Telegram-Bot-Api-Secret-Token`), `getChatMember`, `deleteMessage`, `POST /auth/telegram-exchange` | `/auth/telegram?t=…` sahifasi |
| 5 | Kabinet: yon menyu, til, tema, bo'limlar, hisoblagichlar | 🟡 `/kabinet` bor (kurs xaritasi), yon menyu yo'q | — | `GET /me/summary` (hisoblagichlar) | `src/app/kabinet/layout.tsx` qayta quriladi, `src/components/kabinet/*` |
| 6 | Obunasiz cheklovlar | 🟡 backend tekshiruvi bor, ro'yxat ham yopiq | — | `collections` ro'yxatini ochish, `saved` qarori | Qulf holatlari + `/tariflar` |
| 7 | Imtihon topshirish (30/30, bepul 1, server vaqti) | 🟡 random/final asos bor | `MockExamAttempt` (userId, startedAt, deadlineAt, finishedAt, total, correct, durationSec, optionOrder JSON, questionIds), `MockExamAnswer`, `UserMistake` (userId+questionId unique, wrongCount, lastWrongAt, source, resolvedAt) | `mock-exam/*`: start, savollar (javobsiz), javob (feedbacksiz), finish (tasdiq + natija), bepul limit `AppSetting` | Imtihon sahifasi: watermark, `user-select:none`, `@media print`, copy/contextmenu bloki |
| 8 | Qoidalar, belgilar, jarimalar (lex.uz) | ❌ | `RuleChapter`/`RuleItem`, `RoadSignGroup`/`RoadSign`, `Fine` (3 til, `sourceUrl`, `sourceDate`) | `GET /rules`, `/road-signs`, `/fines?q=` + admin CRUD | 3 sahifa + qidiruv |
| 9 | Imtihonda tushgan savol | ❌ | `ExamReportedQuestion` (userId, til, toifa, examDate, text, options JSON, correctIndex null = "bilmayman", izoh, status, adminNote) | `POST/GET /me/exam-reports`, `admin/exam-reports` | Forma, "Mening yuborgan savollarim" (yangi tab), admin bo'limi |
| 10 | Obuna: tariflar, to'lov tarixi, murojaat | 🟡 tariflar va Payme/Click bor | — | `GET /payments/history` (Order + Payment) | Kabinet bo'limi |
| 11 | Profil: avatar, holat, obuna, seanslar | 🟡 `GET /me` bor | `User.avatarKey String?` | `POST /me/avatar`, `GET /me/sessions`, `POST /me/sessions/:id/revoke` | Profil sahifasi |
| 12 | Referal | ❌ | `User.referralCode String? @unique`; `Referral` (referrerId, referredUserId @unique, createdAt, firstPaidAt?, bonusStatus?, bonusAmount?) | `GET /me/referral`; ro'yxatdan o'tishda `ref` kodi; to'lov tasdiqlanganda `firstPaidAt` | Referal sahifasi |
| 13 | Bilimlar jangi | ❌ | `UserStats` (userId PK, solvedTests, timeSpentSec, correct, updatedAt; score bo'yicha indeks) | `GET /leaderboard?top=10\|100` (CDN kesh) | Reyting sahifasi |
| 14 | Reset yangi natijalarga tegmaydi; ma'lumot yo'qolmaydi; dizayn | 🟡 | yangi jadvallar resetga qo'shilmaydi | `weekly-reset` o'zgarmaydi | `src/app/globals.css`: hozir primary `#ff5e00` (olovrang), dark accent `#00e5ff` (moviy) — oltin aksentga o'tish **qaror kerak** |

---

## E) Preview muhiti va xavfsiz sinov muhiti

**Hozirgi holat:**
- Backend (`pravatayyor-backend`): `DATABASE_URL`, `DATABASE_URL_UNPOOLED` va Neon/Postgres o'zgaruvchilari **Production va Preview uchun bir xil** (Neon integratsiyasi). Preview backend deploy **production bazasiga ulanadi** va `vercel-build` (`prisma migrate deploy && nest build && npm run seed`) **production'ga migratsiya qo'llaydi**.
- `PAYMENT_ENFORCED`, `CRON_SECRET` Preview'da ham bor. Payme/Click kalitlari faqat Production'da.
- Frontend (`pravatayyor`): `NEXT_PUBLIC_API_URL` Production'da va faqat eski branch'lar (`day1-tests`…`day6-tests`, `admin-panel`) uchun. `feature/v2` uchun yo'q — preview'da API manzili bo'sh (`?? ""`), sahifa backend'siz qoladi.
- Cron'lar faqat production deploy'da ishlaydi.

**Taklif (production'ga tegmaydigan staging):**
1. **Neon branch** `v2-staging` (production'dan copy-on-write). Ikki variant — qaror kerak:
   - (a) production nusxasi + darhol anonimlashtirish skripti (telefon, ism, IP, sessiya tokenlari almashtiriladi);
   - (b) bo'sh sxema + seed (`npm run seed` + test foydalanuvchilar). Shaxsiy ma'lumot nusxalanmaydi.
   - Neon'da avtomatik uxlash (autosuspend) yoqiladi — CU-soat sarfi kam bo'ladi (2026-11-24 dagi Neon kvotasi tugashi kabi xavfni kamaytiradi).
2. **Alohida backend Vercel loyihasi** (`pravatayyor-backend-staging`) — o'z env'i bilan: Neon branch URL, Payme/Click yo'q yoki sandbox, cron yo'q, alohida Telegram test bot tokeni. Bu Preview env'ni production bazadan ajratishdan xavfsizroq: asosiy loyihaning sozlamalariga tegilmaydi.
   - Muqobil: asosiy backend loyihasida `feature/v2` branch'i uchun maxsus Preview env (`DATABASE_URL` → Neon branch). Lekin boshqa branch'lar avvalgidek production bazaga ulanib qoladi.
3. **Frontend** `feature/v2` branch env: `NEXT_PUBLIC_API_URL` → staging backend. Push'dan **oldin** qo'shiladi (aks holda build uni olmaydi).
4. Staging backend'da `ALLOWED_ORIGIN` — faqat preview domeni.

---

## F) Onlayn holat va reyting — xarajatni oshirmaslik

**Onlayn/oflayn:**
- Yangi heartbeat yoki WebSocket **qo'shilmaydi**.
- `SessionMiddleware` allaqachon `Session.lastSeenAt` va `User.lastActiveAt`ni 5 daqiqada ko'pi bilan bir marta yozadi (`ACTIVITY_WRITE_INTERVAL_MS`, `auth.service.ts`).
- "Onlayn" = `lastActiveAt > now − 5 daq` (o'qishda hisoblanadi). Qo'shimcha yozuv ham, so'rov ham yo'q.

**Reyting (Top 10 / Top 100):**
- `AnswerLog` (322 ming+ qator) bo'yicha har so'rovda hisoblanmaydi.
- `UserStats` — test yoki imtihon **tugaganda** bitta `upsert` (yechilgan testlar +1, vaqt +N). Haftalik reset unga tegmaydi.
- `GET /leaderboard` — indeks bo'yicha `LIMIT 100`, javob shaxsiy emas (ism + familiya bosh harfi + sonlar). Shuning uchun `Cache-Control: public, s-maxage=120, stale-while-revalidate=600` bilan **Vercel CDN keshlaydi**: daqiqasiga ko'pi bilan ~1 funksiya chaqiruvi, Neon kam uyg'onadi.
- Onlayn belgisi shu kesh ichida (≤2 daq kechikish bilan).
- Kabinet hisoblagichlari: "saytdagi jami savollar" ham CDN keshli ommaviy endpoint; shaxsiy sonlar (`saved`, `mistakes`) bitta `GET /me/summary`da.
- Tez-tez poll qiladigan klient kodi yozilmaydi.

---

## G) Xavflar, bosqichlar va orqaga qaytarish

### Xavflar
1. **Preview = production bazasi.** v2 migratsiyali har qanday preview production'ni o'zgartiradi. Birinchi navbatda staging (E) kerak.
2. **Markaz o'quvchilari (69, faol 38):** kirish usuli o'zgaradi ("Men shu yerda o'qiyman" yo'qoladi). Telefon + parol bilan kirish ularga ham ishlashi shart; yagona qurilma qoidasi buzilmasligi kerak.
3. **19 ta ro'yxatdan o'tgan SELF parolsiz** — ularga parol qo'yish yo'li kerak, aks holda yangi qurilmadan kira olmaydi.
4. **Rate limit:** `@nestjs/throttler` xotirada (`backend/src/app.module.ts`) — Vercel'da har instansiya alohida, ishonchsiz. Login va ro'yxatdan o'tish limiti DB'da bo'lishi kerak (`UserLoginAttempt` naqshi). Captcha yo'qligi sababli bu muhim.
5. **Telegram'da parol yozish:** bot xabarni darhol o'chirsa ham, u Telegram serverida va foydalanuvchi qurilmasida qisqa vaqt turadi. Webhook so'rovi tanasi loglarga yozilmasligi kerak (Nest/Vercel logida body chiqarilmaydi — buni tekshirish shart).
   - Xavfsizroq muqobil: bot parol so'ramaydi, saytga **bir martalik "parol o'rnatish" havolasi**ni yuboradi — qaror kerak.
6. **A'zolik tekshiruvi:** `getChatMember` uchun bot guruh va kanalda **admin** bo'lishi va ularning chat ID'si kerak (taklif havolasi `+…` ID emas).
7. **Skrinshotga qarshi himoya** to'liq bo'lmaydi (telefon kamerasi, OS skrinshoti). Watermark + nusxalash/chop etish bloki faqat to'siq — mijozga shunday aytish kerak.
8. **lex.uz kontenti:** rasmiy hujjat matnlari (qoidalar, MJtK) odatda mualliflik huquqi obyekti emas. Lekin matn va belgilar rasmlarini qo'lda, manba havolasi va sanasi bilan kiritish kerak. Jarimalar BHM (bazaviy hisoblash miqdori) da va o'zgaradi — sanasi ko'rsatilishi kerak.
9. **Biletlar ro'yxatini ochish** — faqat ro'yxat (nom, son); savollar va javoblar hozirgi tekshiruvda qoladi.
10. **Referal suiiste'moli:** o'zini o'zi taklif qilish, bitta IP'dan ko'p akkaunt. Hozir bonus yo'q, shuning uchun xavf past; `Referral.referredUserId` UNIQUE.
11. **Katta o'zgarish birdaniga chiqsa** qaytarish qiyin → har bo'lim bayroq (flag) ortida.

### Bosqichlar (har biri alohida PR, alohida deploy, alohida tasdiq)
| # | Bosqich | Migratsiya | Orqaga qaytarish |
|---|---|---|---|
| 0 | Staging: Neon branch + staging backend + frontend branch env | yo'q (production'da) | staging'ni o'chirish |
| 1 | Kirish backend: `POST /auth/register`, `POST /auth/login` (SELF + CENTER telefon+parol), DB rate limit, `GET /me/sessions`, sessiyani yopish. Eski endpointlar ishlayveradi | **yo'q** | oldingi deploy; yangi endpointlar ishlatilmaydi |
| 2 | Bosh sahifa v2 + yagona kirish oynasi (flag `NEXT_PUBLIC_V2_AUTH`) | yo'q | flag o'chiriladi |
| 3 | Kabinet qobig'i: yon menyu, til, tema, hisoblagichlar; mavjud sahifalar ichida | yo'q | flag |
| 4 | Obunasiz cheklovlar (biletlar ro'yxati ochiq, qulflar), `saved` qarori | yo'q | oldingi deploy |
| 5 | Imtihon topshirish + Mening natijalarim + xato savollar | `MockExam*`, `UserMistake` | flag; jadvallar qoladi (zararsiz) |
| 6 | Profil: avatar, seanslar; obuna bo'limi va to'lov tarixi | `User.avatarKey` | flag |
| 7 | Telegram bot (ro'yxatdan o'tish, tiklash, bir martalik havola) | `TelegramBotState`, `TelegramLoginToken`, `User.telegramUserId` | webhook'ni o'chirish (`deleteWebhook`) |
| 8 | Referal | `Referral`, `User.referralCode` | flag |
| 9 | Bilimlar jangi | `UserStats` | flag |
| 10 | Imtihonda tushgan savol + admin bo'limi | `ExamReportedQuestion` | flag |
| 11 | Qoidalar, belgilar, jarimalar | `Rule*`, `RoadSign*`, `Fine` | flag |

Har bosqichda:
- production zaxirasi (`pg_dump`) migratsiyadan oldin;
- migratsiya faqat qo'shuvchi — qaytarishda kod oldingi deploy'ga qaytadi, jadvallar zararsiz qoladi;
- tartib: backend → frontend (`main`);
- e2e testlar, haftalik reset testlari va 1280/375 px brauzer tekshiruvi.

---

## Kerakli qarorlar (mijozdan)
1. **Markaz o'quvchilari:** v2'da yagona oynadan telefon + parol bilan kirishadimi (login maydonisiz)? Yagona qurilma qoidasi qoladimi? `centerAccess` obuna bilan tengmi (kurs, imtihon, biletlar)?
2. **19 ta parolsiz SELF:** parolni Telegram bot orqali tiklashadimi, yoki admin qo'yib beradimi?
3. **Anonim progress** (faqat 1 akkaunt): ko'chirilmasin — tasdiqlaysizmi?
4. **Telegram'da parol:** chatda yozish (talabdagidek) yoki bot yuboradigan bir martalik "parol o'rnatish" havolasi (tavsiya)?
5. **Telegram:** bot tokeni, guruh va kanal chat ID'lari; bot ikkalasida admin qilinadimi?
6. **Imtihon topshirish:** savollar qaysi bazadan (biletlar / kurs / hammasi)? Obunachilarga cheksizmi? "Toifa" ro'yxati (A, B, C, …)?
7. **Bilimlar jangi:** reyting nimaga qarab (yechilgan testlar, to'g'ri javoblar, imtihon bali)? Davr (hafta / hamma vaqt)? Markaz o'quvchilari ham kiradimi?
8. **Qoidalar va belgilar:** matnni kim tayyorlaydi (biz lex.uz'dan qo'lda), belgilar rasmlarini rasmiy ilovadan olish ma'qulmi?
9. **Staging:** anonimlashtirilgan production nusxasi yoki bo'sh seed? Alohida backend loyihasi (tavsiya) yoki Preview env?
10. **Avatar:** rasm yuklash (moderatsiya kerak) yoki tayyor avatarlardan tanlash?
11. **Saqlangan savollar** obuna tugagach ochiq qoladimi (hozir javoblari ko'rinadi)?
12. **Dizayn:** hozirgi aksent — olovrang `#ff5e00` va moviy `#00e5ff`. "Oltin/olovrang" uchun moviyni oltinga almashtiramizmi?
13. **Eski oqim:** "Kursga yozilish" orqali qo'lda to'lov so'rovi (`POST /payments/request`) olib tashlanadimi?

## Birinchi kod bosqichi taklifi
**Bosqich 0 + 1** — production bazaga va foydalanuvchilarga ko'rinadigan hech narsaga tegmaydi:
1. Staging (E): Neon branch + alohida staging backend + `feature/v2` frontend env (sizning tasdig'ingiz va Neon/Vercel'dagi harakatlaringiz bilan).
2. Backend, **migratsiyasiz** (`passwordHash` va `UserLoginAttempt` bor):
   - `POST /auth/register` — ism, telefon (+998), parol (8+, katta/kichik harf, raqam), tasdiq, imtihon holati, rozilik; DB rate limit (IP va telefon); band raqam → 409 `PHONE_TAKEN`; muvaffaqiyatda sessiya tokeni.
   - `POST /auth/login` — telefon + parol; SELF va CENTER (CENTER uchun yagona qurilma va `siteAccessBlocked` saqlanadi); xato urinishlar `UserLoginAttempt`da.
   - `GET /me/sessions`, `POST /me/sessions/:id/revoke`.
   - E2E testlar: parol qoidalari, rate limit, band raqam, CENTER kirishi, bloklangan akkaunt, eski `center/login` va anonim oqim buzilmaganligi.
3. Frontend o'zgarmaydi (bosqich 2 da flag bilan ulanadi).

---

## 1-bosqich (backend) — amalga oshirildi (lokal, 2026-12-23)
- `POST /auth/register` — ism, familiya (ixtiyoriy), telefon (+998), parol + tasdiq (8+, katta/kichik harf, raqam),
  imtihon holati, rozilik. Anonim seans bilan kelsa — o'sha foydalanuvchida (faollik saqlanadi), token almashtiriladi.
  Band raqam — 409 `PHONE_TAKEN`; mavjud akkauntga parol hech qachon qo'yilmaydi.
- `POST /auth/login` — telefon + parol (SELF va CENTER). Noto'g'ri telefon / parol / parolsiz akkaunt — bir xil 401.
  CENTER: yagona qurilma, `siteAccessBlocked` → 403 `SITE_CLOSED`, faolsiz → 403 `ACCOUNT_INACTIVE`.
- Cheklov bazada (`UserLoginAttempt`, migratsiyasiz). 2-bosqichda qiymatlar o'zgardi — pastga qarang.
- `GET /auth/sessions`, `POST /auth/sessions/:id/revoke`.
- `GET /saved`: kursga kirishi yo'q foydalanuvchiga `correctOptionId`, `keyword(s)`, `explanation` qaytmaydi
  (`answerLocked: true`, `subscriptionRequired: true`).
- `GET /collections`, `GET /collections/groups` — obunasiz ochiq; savollar, javob tekshiruvi, natija — yopiq (403 `PAYMENT_REQUIRED`).
- Eski yo'llar o'zgarmagan: `POST /auth/session`, `POST /auth/center/login`, `POST /me/register`, admin kirishi.

## Staging: foydalanuvchi bajaradigan amallar (faqat env nomlari)

> **Eskirgan (2026-12-24):** frontend Git preview o'rniga alohida `pravatayyor-staging` loyihasi. Amaldagi tartib — pastdagi "Staging: yakuniy tartib" bo'limi.
**Neon**
1. Production loyihasida yangi branch, masalan `v2-staging`, **"Schema only"** rejimida (ma'lumotsiz).
   Muqobil — alohida Neon loyihasi (kvota va hisoblash to'liq ajraladi).
2. Autosuspend (uxlash) yoqilgan bo'lsin; pooled va unpooled ulanish manzillarini oling.
3. Kontent ko'chirish (savollar, variantlar, kalit so'zlar, mavzu/to'plam tuzilmasi, rasm yozuvlari) — alohida
   skript bilan, sizning tasdig'ingizdan keyin. Foydalanuvchi, seans, to'lov, natija jadvallari ko'chirilmaydi.
   Rasmlar: yozuvlardagi URL production rasmlariga (faqat o'qish) ishora qiladi yoki alohida bucket — qaror kerak.

**Vercel — yangi backend loyihasi** (masalan `pravatayyor-backend-staging`, Git'ga ulanmagan, CLI deploy)
- Kerak: `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (Neon staging), `ALLOWED_ORIGIN` (faqat preview domeni),
  `PUBLIC_BASE_URL`, `ADMIN_SESSION_SECRET` (frontend Preview'dagi bilan bir xil), `ADMIN_ACCESS_CODE_HASH`,
  `CRON_SECRET`, `PAYMENT_ENFORCED`, `PAYMENTS_ENABLED` (o'chiq).
- Keyinroq (bot bosqichi): test bot uchun Telegram env'lari (nomlari o'sha bosqichda aniqlanadi).
- Qo'yilmaydi: `PAYME_*`, `CLICK_*`, `S3_*` (production bucket), `ANTHROPIC_API_KEY`, `WEEKLY_SCHEDULE_START`,
  `INITIAL_RESET_ON_DEPLOY`, `TESTER_RESET_ON_DEPLOY`. Cron'lar staging'da kerak emas.

**Vercel — frontend (`pravatayyor`), Preview, faqat `feature/v2` branch'i uchun** (push'dan OLDIN)
- `NEXT_PUBLIC_API_URL` va `ADMIN_API_URL` → staging backend manzili.
- `NEXT_PUBLIC_PAYMENTS_ENABLED` — o'chiq.

## Preview muhitini production bazasidan uzish tartibi
1. Vercel → `pravatayyor-backend` → Integrations → Neon → sozlamalar: env sinxronlashda **Preview**ni o'chiring
   (yoki "har preview uchun branch" funksiyasini yoqmang — u production nusxasini yaratadi).
2. Settings → Environment Variables: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `PG*`, `POSTGRES_*`, `NEON_*`
   o'zgaruvchilarida faqat **Production** qolsin (Preview belgisini olib tashlang).
3. Tekshiruv: `vercel env ls` (backend papkasida) — yuqoridagi nomlar yonida faqat `Production` yozilgan bo'lsin.
4. Shundan keyin backend preview deploy'i bazasiz qoladi va `prisma migrate deploy` bosqichida xato bilan to'xtaydi —
   production'ga tegmaydi. v2 sinovlari faqat staging backend loyihasida.
5. Qo'shimcha himoya — 2-bosqichda yozildi: `scripts/vercel-build.mjs` (pastga qarang).

## 2-bosqich — amalga oshirildi (lokal, 2026-12-23)
**Backend**
- Familiya majburiy (`PasswordRegisterDto.lastName`).
- Barcha cheklov qiymatlari bitta faylda — `src/auth/login-limits.ts`:
  kirish — telefon 5 / IP 100 xato (15 daqiqa, markaz logini bilan umumiy IP hisobi);
  ro'yxatdan o'tish — telefon 5 urinish (15 daqiqa), IP 100 urinish (1 soat).
  Eski `POST /me/register`ning IP-soat limiti ham shu fayldagi qiymatdan olinadi (standart 30 → 100,
  `REGISTER_LIMIT_PER_IP_HOUR` bilan o'zgartiriladi) — ikki limit bir-biriga zid emas.
- Mijozning haqiqiy IP'si: brauzer backend'ga to'g'ridan-to'g'ri so'rov yuboradi (frontend bundle'idagi manzil —
  backend domeni, proksi yo'q). Vercel'da `req.ip` platforma proksisi bo'lishi mumkin, shuning uchun bazadagi
  cheklov `requestIp()` (`x-vercel-forwarded-for` / `x-forwarded-for`) bilan ishlaydi. Endi umumiy xotiradagi
  `UserThrottlerGuard` ham sessiyasiz so'rovlarda `requestIp()` kalitidan foydalanadi (avval `req.ip` edi —
  ko'p foydalanuvchi bitta kalitga tushib qolishi mumkin edi).
- Javobda akkaunt turi: `POST /auth/login` va `/auth/register` → `{ token, expiresAt, type }`.
- Admin: `POST /admin/users/:id/temp-password` (ruxsat `users`). Faqat SELF va ro'yxatdan o'tgan foydalanuvchi;
  markaz o'quvchisi — 400 `CENTER_STUDENT` (o'z bo'limi bor). 10 belgili parol serverda yaratiladi (qoidaga mos,
  o'xshash belgilarsiz), javobda bir marta, `Cache-Control: no-store`. Barcha seanslar o'chiriladi, telefon
  bo'yicha xato kirishlar hisobi tozalanadi. Audit: `user.temp_password_set`, faqat `sessionsRevoked` soni.
- Build himoyasi: `vercel-build` → `node scripts/vercel-build.mjs`. `VERCEL_ENV=production` yoki
  `STAGING_DB_MIGRATIONS=true` bo'lsa — avvalgidek `prisma migrate deploy && nest build && npm run seed`;
  aks holda (preview, development, lokal) faqat `nest build`. Staging backend loyihasida bu env Preview uchun
  `true` qilib qo'yiladi.

**Frontend**
- Bosh sahifa: "Kursga yozilish" va "Men shu yerda o'qiyman" olib tashlandi. Header'da "Kirish" va "Boshlash".
  Kirgan foydalanuvchida bitta "Kabinetga o'tish". Har bir harakat tugmasi: kirgan — `/kabinet`, aks holda kirish oynasi.
  Kirganlik mavjud token bilan `/me` orqali aniqlanadi (yangi sessiya ochilmaydi) — hozir kirganlar chiqarilmaydi.
- `src/components/auth/AuthModal.tsx`: kirish (telefon maskasi, parolni ko'rsatish/yashirish, "Parolni
  unutdingizmi?", "Ro'yxatdan o'tish"); ro'yxatdan o'tish (ism, familiya, telefon, parol + tasdiq, jonli talablar,
  "Parolingizni hech kimga aytmang", imtihon holati, oferta roziligi; band raqam → "Akkauntga kirish" raqam bilan);
  parolni tiklash (telefon maydonisiz: admin va bot tugmalari). Bot tugmalari `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED`.
- Eski markaz kirishi: seans bekor qilinganda (`pt_kicked`) yangi kirish oynasi sabab bilan ochiladi;
  `/?kirish`, `/?login`, `/#kirish` — kirish oynasi, `/?royxat` — ro'yxatdan o'tish.
- Chiqish: `signOut()` serverdagi sessiyani ham o'chiradi; `/tolov` sahifasiga ham "Chiqish" qo'shildi
  (to'lovsiz yangi foydalanuvchi kabinetga kira olmaydi, chiqish tugmasi yo'q edi).
- Ranglar: `--neon-cyan` → `--gold` (yorug': `#8a6100`, oq fonda 5.5:1; qorong'i: `#f5c542`, 12:1).
  To'q sariq tugmalardagi matn `--on-orange` (6.5:1; oldin yorug' rejimda ~3:1 edi).
- Telefon (360 px) header'ida mavzu tugmasi menyu ichiga o'tdi.
- O'chirildi: `RegisterModal/`, `CenterLoginModal.tsx`, `EnrollButton.tsx` (lug'atdagi eski kalitlar qoldi).

## 3-bosqich — amalga oshirildi (lokal, 2026-12-23)
**Migratsiya yo'q** — barcha yangi endpoint'lar mavjud jadvallardan foydalanadi.

**Backend**
- `GET /me/summary` (sevimlilar, xatolar — hozircha 0, saytdagi jami chiqarilgan savollar; 5 daqiqa kesh),
  `GET /me/profile`, `GET /me/payment-history` (faqat o'ziniki; Payme/Click buyurtmalari + qo'lda so'rovlar).
- `GET /meta/content-stats` — ommaviy, keshlangan: chiqarilgan biletlar, ulardagi savollar, jami savollar.
  Bosh sahifa va pastki CTA shu sonlardan; son olinmasa matn sonsiz.
- `POST /auth/password` — eski parol bilan almashtirish; boshqa seanslar yopiladi, joriy seans qoladi.
  Noto'g'ri joriy parol — **400** `CURRENT_PASSWORD_INVALID` (401 bo'lsa klient foydalanuvchini anonim seansga o'tkazib yuborardi).
  Cheklov: foydalanuvchi bo'yicha 5 ta xato / 15 daqiqa, IP bo'yicha 100 ta.
- Tarif huquqlari backendda allaqachon farqlanardi (tekshirildi): Standart — videosiz (`VIDEO_NOT_INCLUDED`),
  kurs testi video shartisiz; Premium/Mentor/markaz/qo'lda tasdiqlangan — video bilan. Har tarif uchun e2e:
  `test/v2-kabinet.e2e-spec.ts` (obunasiz, tugagan, kirishi yopilgan markaz o'quvchisi, Standart, Premium, Mentor,
  qo'lda, markaz × 9 ta pullik endpoint).

**Frontend**
- Yangi qobiq `src/components/kabinet/v2/KabinetShell.tsx` (`app/kabinet/(shell)/`): kompyuterda yon menyu,
  telefonda chiqib keladigan menyu; pastda til (Lotin/Kirill/Rus), Kun/Tun, ism-familiya, tarif, Chiqish → `/`.
- Sahifalar: `/kabinet` (bosh ekran), `/kabinet/kurs` (eski kabinet — 7 kunlik kurs), `/kabinet/trenirovka`,
  `/kabinet/biletlar`, `/kabinet/obuna`, `/kabinet/profil`. Random, imtihon, sertifikatlar, sevimlilar — avvalgi sahifalar.
- `/tolov` ga majburiy yo'naltirishlar olib tashlandi; `PAYMENT_REQUIRED` → global "Bu bo'lim uchun obuna kerak"
  oynasi (`SubscriptionGate.tsx`). Standart dars sahifasida video o'rnidagi tugma → "Bu bo'lim Premium tarifida".
- Tayyor bo'lmagan bo'limlar: `NEXT_PUBLIC_V2_UPCOMING_SECTIONS=true` bo'lmasa menyuda umuman yo'q.
- Savol-javob guruhi havolasi: `NEXT_PUBLIC_QA_GROUP_URL` (bo'sh — tugma ko'rinmaydi).
- Oynalar fonlari to'liq shaffof emas; `prefers-reduced-motion` da oynalar animatsiyasiz (`globals.css`).

**Staging kontenti**: `backend/scripts/staging-copy-content.ts` (`npm run staging:copy-content`) — pastga qarang.

## Staging: birinchi deploy qadamlari (3-bosqichdan keyin; faqat nomlar va formatlar)

> **Eskirgan (2026-12-24):** frontend Git preview o'rniga alohida `pravatayyor-staging` loyihasi. Amaldagi tartib — pastdagi "Staging: yakuniy tartib" bo'limi.
1. **Neon**: staging bazasi — nomi aynan `staging` (skript boshqa nomda to'xtaydi). Schema only branch yoki alohida loyiha.
2. **Vercel — yangi backend loyihasi** (Git'siz). Production muhitiga:
   - `DATABASE_URL` — `postgresql://<user>:<parol>@<host>-pooler.<region>.aws.neon.tech/staging?sslmode=require`
   - `DATABASE_URL_UNPOOLED` — xuddi shu, `-pooler` siz
   - `ALLOWED_ORIGIN` — frontend preview manzili(lar)i, vergul bilan: `https://<preview>.vercel.app`
   - `PUBLIC_BASE_URL` — staging backend manzili: `https://<staging-backend>.vercel.app`
   - `ADMIN_SESSION_SECRET` — 64 belgili tasodifiy hex (frontend Preview'dagi bilan bir xil)
   - `ADMIN_ACCESS_CODE_HASH` — kirish kodi xeshi (base64), `CRON_SECRET` — tasodifiy satr
   - `PAYMENT_ENFORCED=true`; `PAYMENTS_ENABLED=false`; `SMS_VERIFICATION_ENABLED` qo'yilmaydi (o'chiq)
   - Qo'yilmaydi: `PAYME_*`, `CLICK_*`, `S3_*`, `ANTHROPIC_API_KEY`, `ESKIZ_*`, `STAGING_DB_MIGRATIONS` (kerak emas).
3. `cd backend && vercel deploy --prod` (staging loyihasiga bog'langan papkada). Build: migratsiya → nest build → seed.
4. Kontent: lokal kompyuterda, backend/ ichida —
   `STAGING_COPY_SOURCE_URL=<production, faqat o'qish> STAGING_COPY_TARGET_URL=<staging unpooled> STAGING_COPY_IMAGE_BASE_URL=https://<production-backend> npm run staging:copy-content`
   (dry-run, sonlarni ko'ring), keyin oxiriga `-- --apply`. Manba READ ONLY tranzaksiyada o'qiladi.
5. **Frontend Preview** (`feature/v2` uchun): `NEXT_PUBLIC_API_URL`, `ADMIN_API_URL` → staging backend;
   `ADMIN_SESSION_SECRET` (2-band bilan bir xil); `NEXT_PUBLIC_PAYMENTS_ENABLED=false`;
   ixtiyoriy: `NEXT_PUBLIC_QA_GROUP_URL`, `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED`, `NEXT_PUBLIC_V2_UPCOMING_SECTIONS`.
6. Eslatma: `backend/vercel.json` dagi cron'lar staging production deploy'ida ham ishlaydi (faqat staging bazasiga);
   `ANTHROPIC_API_KEY` bo'lmasa AI qismlari "sozlanmagan" holatda qoladi.

## Staging: yakuniy tartib (2026-12-24)
Ikki alohida Vercel loyihasi, ikkalasi ham Git'ga ulanmagan, faqat CLI bilan **Production** muhitiga chiqadi
(staging loyihasining "Production"i — sinov sayti):
- `pravatayyor-backend-staging` → `https://pravatayyor-backend-staging.vercel.app`
- `pravatayyor-staging` (frontend) → `https://pravatayyor-staging.vercel.app`

Asosiy loyihalar (`pravatayyor`, `pravatayyor-backend`) va hozirgi papkalardagi `.vercel` ulanishlari o'zgarmaydi.

### Staging bayrog'i
- Frontend `NEXT_PUBLIC_STAGING=true`: tepada "SINOV SAYTI" yozuvi; `robots.txt` — `Disallow: /`; sahifalarda
  `noindex, nofollow` (meta va `X-Robots-Tag`); `NEXT_PUBLIC_PAYMENTS_ENABLED` qiymatidan qat'i nazar to'lov o'chiq.
- Backend `STAGING=true`: `PAYMENTS_ENABLED=true` bo'lsa ham Payme/Click o'chiq; barcha javoblarda `X-Robots-Tag: noindex, nofollow`.

### Env — backend (`pravatayyor-backend-staging`, Production)
| Nomi | Format | Holat |
|---|---|---|
| `DATABASE_URL` | `postgresql://<user>:<parol>@<host>-pooler.<region>.aws.neon.tech/staging?sslmode=require` | maxfiy, bor |
| `DATABASE_URL_UNPOOLED` | xuddi shu, `-pooler` siz | maxfiy, bor |
| `ADMIN_SESSION_SECRET` | 64 belgili hex; frontend staging bilan **bir xil** | maxfiy, bor |
| `CRON_SECRET` | tasodifiy satr | maxfiy, bor |
| `ADMIN_ACCESS_CODE_HASH` | argon2id xeshi, base64 (`npm run -s admin:hash-code`) | maxfiy, **yo'q** |
| `ALLOWED_ORIGIN` | `https://pravatayyor-staging.vercel.app` (vergul bilan bir nechta) | bor — qiymatini tekshiring |
| `PUBLIC_BASE_URL` | `https://pravatayyor-backend-staging.vercel.app` | bor |
| `STAGING` | `true` | bor |
| `PAYMENTS_ENABLED` | `false` | bor |
| `PAYMENT_ENFORCED` | `true` | bor |
| `ANTHROPIC_API_KEY` | AI import/tahlil sinovi kerak bo'lsa (alohida kalit, byudjet bilan) | maxfiy, ixtiyoriy |

Qo'yilmaydi: `PAYME_*`, `CLICK_*`, `S3_*` (production bucket), `ESKIZ_*`, `WEEKLY_SCHEDULE_START`,
`INITIAL_RESET_ON_DEPLOY`, `TESTER_RESET_ON_DEPLOY`, `RESET_CRON_SECRET`, `STORAGE_DRIVER` (Vercel'da standart `db`).

### Env — frontend (`pravatayyor-staging`, Production)
| Nomi | Format | Holat |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `https://pravatayyor-backend-staging.vercel.app` | bor |
| `ADMIN_API_URL` | xuddi shu | bor |
| `ADMIN_SESSION_SECRET` | backend staging bilan bir xil | maxfiy, bor |
| `NEXT_PUBLIC_PAYMENTS_ENABLED` | `false` | bor |
| `NEXT_PUBLIC_STAGING` | `true` | bor |
| `NEXT_PUBLIC_QA_GROUP_URL` | `https://t.me/...` | bor |
| `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED`, `NEXT_PUBLIC_V2_UPCOMING_SECTIONS` | `true`/yo'q | ixtiyoriy, yo'q |

`ALLOWED_ORIGIN` frontend kodida ishlatilmaydi (loyihada bor — zarari yo'q).

### Deploy tartibi (foydalanuvchi bajaradi)
1. Alohida worktree: `git worktree add ~/dev/PravaGO-staging feature/v2` va `cd ~/dev/PravaGO-staging && npm ci && (cd backend && npm ci)`.
2. Ulash (faqat shu worktree'da):
   `cd ~/dev/PravaGO-staging/backend && vercel link --project pravatayyor-backend-staging --yes`
   `cd ~/dev/PravaGO-staging && vercel link --project pravatayyor-staging --yes`
   `vercel link` yaratgan `.env.local` fayllarini o'chiring (`rm .env.local backend/.env.local`).
   Har deploy'dan oldin: `cat .vercel/project.json` — `projectName` staging ekanini tekshiring.
3. Backend: `cd ~/dev/PravaGO-staging/backend && vercel deploy --prod` (build: migratsiya → nest build → seed, faqat staging bazasi).
4. Kontent (lokal, `backend/` ichida): `STAGING_COPY_SOURCE_URL=<production, faqat o'qish> STAGING_COPY_TARGET_URL=<staging unpooled>
   STAGING_COPY_IMAGE_BASE_URL=https://pravatayyor-backend.vercel.app npm run staging:copy-content` → sonlarni ko'ring → `-- --apply`.
5. Frontend: `cd ~/dev/PravaGO-staging && vercel deploy --prod`.
6. Tekshiruv: `curl -sI https://pravatayyor-staging.vercel.app | grep -i x-robots-tag` → `noindex, nofollow`;
   sahifa tepasida "SINOV SAYTI"; `/kabinet/obuna` da to'lov tugmasi yo'q.
7. Yangilash: worktree'da `git pull` (yoki `git merge feature/v2`), so'ng 3 va 5-qadamlar.

### `ADMIN_ACCESS_CODE_HASH` ni lokal yasash (kod ekranda ko'rinmaydi, xesh buferga ko'chiriladi)
```sh
cd ~/dev/PravaGO-day1/backend && read -rs "KOD?Maxsus kod: " && echo && printf '%s' "$KOD" | npm run -s admin:hash-code | tr -d '\n' | pbcopy; unset KOD; echo "Xesh buferda"
```
So'ng: staging backend papkasida `vercel env add ADMIN_ACCESS_CODE_HASH production --sensitive` va buferdagini joylashtiring.

## 5-bosqich — amalga oshirildi (lokal, 2026-12-24)
Migratsiya `20261224100000_v2_reports_referral_leaderboard`, faqat qo'shuvchi: `ExamReportedQuestion`, `Referral`, `LeaderboardStat`,
`User.referralCode` (UNIQUE), `User.avatarAssetId`, `User.leaderboardHidden`. Production tartibi: 4-bosqich migratsiyalaridan keyin.

- **Imtihonda tushgan savol** (`/kabinet/imtihon-savollari`, `?tab=mine`): til, toifa (`EXAM_CATEGORIES` — backend
  `src/common/exam-categories.ts`, frontend `src/config/exam-categories.ts`), sana (kelajakda emas), matn, 2–6 variant,
  to'g'ri javob yoki "bilmayman" (`correctIndex = null`), izoh. Rasm yo'q. Toshkent kuni bo'yicha 10 ta (advisory lock bilan).
  Admin `/admin/exam-reports`: filtr, holat (yuborildi → ko'rib chiqilmoqda → qo'shildi/rad etildi), rad etishda sabab majburiy
  (foydalanuvchiga ko'rinadi), "Tahrirlagichda ochish" → `/admin/new-tests/<test>/new?report=<id>` qoralamani to'ldiradi;
  "Saqlash" bosilmaguncha hech narsa yaratilmaydi, saqlangach holat "qo'shildi" va `questionId` yoziladi.
- **Referal** (`/kabinet/referal`): kod birinchi so'rovda yaratiladi (8 belgi, chalkash belgilarsiz). `?ref=KOD` brauzerda 30 kun
  saqlanadi (birinchi taklif ustun), `POST /auth/register` ga `ref` bilan ketadi. Bog'lash faqat INSERT, `referredUserId` UNIQUE;
  o'zini o'zi taklif, noma'lum kod, takroriy bog'lash — jim e'tiborsiz. Ro'yxat: ism + familiya bosh harfi, sana, holat.
  "To'lov qilgan" = `paymentStatus = PAID` yoki `Order.status = PAID`. Bonus maydonlari bor, ishlatilmaydi.
- **Bilimlar jangi** (`/kabinet/bilimlar-jangi`): `LeaderboardStat` imtihon yakunlanganda (finish va vaqt tugashi) shu foydalanuvchi
  uchun qayta hisoblanadi (idempotent). Hisoblanmaydi: savollarning yarmidan kamiga javob, bir javobga o'rtacha < 2 soniya.
  Tartib: testlar ↓, to'g'ri ↓, vaqt ↑. `GET /leaderboard?top=10|100` — ommaviy, `s-maxage=120` + xotirada 2 daqiqa;
  javobda ID/telefon/familiya yo'q. `GET /me/leaderboard` — o'z o'rni. Onlayn = `lastActiveAt` < 5 daqiqa.
  Reytingga kirmaydi: ro'yxatdan o'tmagan, faolsiz, sayti yopilgan, "ko'rinmaslik" yoqilgan. Reset'lar tegmaydi (e2e).
- **Avatar** (profil): JPG/PNG/WebP sehrli baytlar bo'yicha, 5 MB; sharp → 256×256 WebP, metama'lumotsiz; `MediaAsset(kind=avatar)`,
  `/media/<id>.webp` (avatar uchun kesh 5 daqiqa, o'chirish tez ta'sir qilsin). Almashtirishda eski fayl o'chadi. Admin
  foydalanuvchi sahifasidan o'chiradi (audit). 4 MB dan katta rasm brauzerda kichraytiriladi (Vercel so'rov limiti ~4.5 MB).
- Menyu: "Hamjamiyat" guruhi (Imtihonda tushgan savol, Bilimlar jangi, Do'stlarni taklif qilish); "Tez orada" da faqat qoidalar.

## 6-bosqich — Telegram bot (lokal, 2026-12-24)
Migratsiya `20261224120000_telegram_bot` (faqat qo'shuvchi): `TelegramUpdate` (qayta ishlangan update_id), `TelegramChat`
(suhbat holati bazada — serverless'da ham to'g'ri), `TelegramLinkToken` (bir martalik havola; faqat SHA-256 xeshi).
Kod: `backend/src/telegram/`, sahifa `/parol-ornatish`.

### Backend env (`pravatayyor-backend` / `-staging`)
| Nomi | Izoh |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Secret. BotFather tokeni |
| `TELEGRAM_WEBHOOK_SECRET` | Secret. 16–256 belgi `A-Za-z0-9_-`; webhook sarlavhasi bilan solishtiriladi |
| `TELEGRAM_CHANNEL_ID` | Kanal chat ID (`-100…`) |
| `TELEGRAM_GROUP_ID` | Guruh chat ID (`-100…`) |
| `TELEGRAM_CHANNEL_INVITE_URL` | https://t.me/+lOb0V7gZkgpjMDdi |
| `TELEGRAM_GROUP_INVITE_URL` | https://t.me/+94zkRUIu-X5kODBi |
| `SITE_URL` | Frontend manzili (staging yoki production), parol havolasi shundan quriladi |

Biror qiymat yo'q yoki formati noto'g'ri — bot o'chiq: `POST /telegram/webhook` 404, qolgan sayt ishlaydi.
Frontend: `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED=true` — kirish oynasidagi "Telegram orqali" tugmalari (aks holda yashirin).

### Chat ID'larni aniqlash
Kanalga va guruhga bittadan xabar yozing, keyin: `cd backend && npm run -s telegram:chat-ids`
(token yashirin kiritiladi, hech narsa saqlanmaydi; webhook o'rnatilgan bo'lsa ogohlantiradi va to'xtaydi).

### Oqim va himoya
- /start → til → kanal **va** guruh a'zoligi (`getChatMember`; xato bo'lsa "Birozdan keyin", o'tkazib yuborilmaydi) →
  faqat "Raqamni yuborish" tugmasi (`contact.user_id = from.id`, +998) → register: ism, familiya, imtihon holati, oferta →
  havola. reset: raqam bor bo'lsa havola, yo'q bo'lsa ro'yxatdan o'tish taklifi; bloklangan/sayti yopilgan — havola yo'q.
- Havola: `SITE_URL/parol-ornatish#t=<token>` — token fragmentda (serverga, loglarga, Referer'ga tushmaydi), 10 daqiqa,
  chatning yangi havolasi eskisini bekor qiladi. Sahifa ochilishi (`inspect`) sarflamaydi; faqat parol saqlanganda atomik
  UPDATE bilan sarflanadi. Register — akkaunt shu paytda yaratiladi; reset — barcha eski seanslar yopiladi.
- Bot parol so'ramaydi; parolga o'xshash xabar o'chiriladi va ogohlantiriladi. Webhook: maxfiy sarlavha, takror `update_id`
  bajarilmaydi, foydalanuvchiga daqiqasiga 20 update. Referal: sayt tugmasi `?start=register-KOD`, kod suhbatda saqlanadi.

### Webhookni staging'dan production'ga ko'chirish
Bitta botda bitta webhook bo'ladi — staging va production bir vaqtda ishlay olmaydi.
1. Staging sinovi: staging backend env'ga 7 ta qiymat, `SITE_URL` = staging frontend; deploy;
   `npm run -s telegram:webhook -- set https://pravatayyor-backend-staging.vercel.app` (token va secret yashirin kiritiladi);
   `npm run -s telegram:webhook -- info` — xatosiz.
2. Production'ga o'tish: production backend env'ga 7 ta qiymat (`SITE_URL` = production sayt; webhook secret yangi bo'lgani
   ma'qul), backend deploy (migratsiya `vercel-build` da qo'llanadi), so'ng
   `npm run -s telegram:webhook -- set https://pravatayyor-backend.vercel.app`. Shu paytdan staging update olmaydi.
3. Frontend production'da `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED=true`, redeploy.
4. Staging'dan bot env'larini olib tashlash (yoki qoldirish — webhook yo'q bo'lsa zarari yo'q). Staging'da ochiq qolgan
   havolalar staging saytiga olib boradi va 10 daqiqada eskiradi.
5. Qaytarish: `telegram:webhook -- set <staging>` yoki `delete`. Kutilayotgan update'lar `set` da tashlanadi (`drop_pending_updates`).
