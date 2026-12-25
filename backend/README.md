# PravaTayyor — Backend (NestJS)

Test/Savollar moduli: mavzular, savollar va variantlarni saqlaydi, hamda
frontend uchun ikkita ochiq endpoint beradi. To'g'ri javob va kalit so'z
faqat foydalanuvchi javob yuborgandan keyin, faqat o'sha bitta savol uchun
qaytariladi — savollar ro'yxati so'ralganda hech qachon chiqmaydi.

## Texnologiyalar

- NestJS (TypeScript)
- PostgreSQL + Prisma ORM
- `helmet`, CORS (faqat `ALLOWED_ORIGIN`), `@nestjs/throttler` (rate-limit)

## Endpointlar

Hammasi sessiya talab qiladi (`Authorization: Bearer`, aks holda 401) va mavzu
kontentiga kirish huquqini tekshiradi: video darsi bor mavzu dars ko'rilmaguncha
403 `LESSON_NOT_COMPLETED` (`LessonsService.assertTopicUnlocked`).

- `GET /topics/:slug/questions` — mavzudagi barcha savollar: matn `{ uz, cyrl, ru }`,
  rasm (`/images/...` — backend manziliga nisbatan, rasmsiz savolda `null`),
  variantlar manbadagi tartibda. `correctOptionId`, `isCorrect` va kalit so'zlar YO'Q.
- `POST /questions/:id/check-answer` — body: `{ "optionId": string }`,
  javob: `{ correct, correctOptionId, keyword, keywords }`. `keywords` —
  `{ question, answer }` (har biri `{ text, highlight: { uz?, cyrl?, ru? } }` yoki
  `null`); `keywords: null` — "kalit so'z mavjud emas". Foydalanuvchi daqiqasiga 20 ta.
- `POST /topics/:slug/attempts` — to'liq test natijasi: `{ answers: [{ questionId, optionId }] }`.
  Foizni server bazadagi to'g'ri javoblar bo'yicha hisoblaydi (kabinetdagi 98% qoidasi).
  `GET /attempts` — foydalanuvchining barcha natijalari.
- `GET /topics/:slug/keywords` — "Kalit so'zlar" bo'limi: mavzuning barcha
  savollari to'g'ri javob, kalit so'zlar va "ko'rib chiqdim" belgisi bilan.
  `PUT /topics/:slug/keywords/:questionId/review` — `{ "reviewed": boolean }` (idempotent).

## Mahalliy ishga tushirish

```bash
cd backend
npm install
cp .env.example .env   # DATABASE_URL, DATABASE_URL_UNPOOLED (lokalda bir xil), ALLOWED_ORIGIN, PUBLIC_BASE_URL to'ldiring
npx prisma migrate dev --name init
npm run seed            # questions.json + images/ ni DB va public/images/ ga yozadi
npm run start:dev
```

Seed manbai `prisma/seed-data/questions.json` va `prisma/seed-data/images/`
papkalarida saqlanadi (repo bilan birga keladi). `npm run seed` bu fayllarni
o'qib DB'ga yozadi va rasmlarni `public/images/` ga nusxalaydi — bu skript
xavfsiz tarzda qayta-qayta ishga tushirilishi mumkin (mavjud yozuvlarni
yangilaydi, dublikat yaratmaydi).

> Hozircha `questions.json` bo'sh (`[]`) — test banklari mavzuma-mavzu
> qaytadan qo'shiladi. Bo'sh fayl bilan seed xatosiz o'tadi.

## Yangi mavzuga video va test qo'shish

Har bir mavzuning barqaror ID'si bor: `day1-topic1` … `day1-topic7`,
`day2-topic1` … (frontend: `src/data/curriculum.ts`). Video va test shu ID'ga
ulanadi. Video ham, test ham bo'lmagan mavzu kabinetda "Tez orada" bo'lib
ko'rinadi va keyingi mavzularni qulflamaydi.

**1. Test banki** (masalan `day1-topic1` uchun):

1. Rasmlarni `prisma/seed-data/images/` ga qo'ying.
2. `prisma/seed-data/questions.json` ga savollarni qo'shing — `topic` maydoni
   mavzu ID'si bilan bir xil bo'lsin:
   ```json
   { "id": 1, "topic": "day1-topic1", "text": "Савол матни", "image": "d1t1-q01.jpg",
     "options": [{ "id": "a", "text": "Жавоб" }, { "id": "b", "text": "Жавоб" }],
     "correctOptionId": "a", "keyword": "Калит сўз" }
   ```
   Ruscha tarjima (ixtiyoriy) — `questions.ru.json` da savol `id` si bo'yicha.
   `id` (tartib) mavzu ichida takrorlanmasin.
3. `prisma/seed.ts` → `TOPIC_TITLES` ga sarlavha qo'shing:
   `"day1-topic1": "1-kun 1-mavzu: Svetofor ishoralari"`.
4. `npm run seed`.
5. Frontend: `src/data/curriculum.ts` da mavzuga `testSlug: "day1-topic1"` qo'shing.

**Kun test banklari** (docx + kalit so'z HTML'laridan) — alohida import:

```bash
npm run import:day2 -- --dry-run   # faqat hisobot: ../content-source/day2/import-report.md
npm run import:day2                # DATABASE_URL dagi bazaga (idempotent)
npm run import:day -- --day 2      # xuddi shu, kun raqami bilan
```

Manba fayllar `<repo>/content-source/dayN/{docx,keywords,ru}/` da (git'ga
tushmaydi). Kunning mavzulari va fayllari — `scripts/import/days.ts` (yangi kun
— shu yerga yozuv). To'g'ri javob — docx'dagi qalin variant, kalit so'zlar —
HTML; mavzular nomi bo'yicha, savollar matni (2-kundan boshlab `data-num` +
matn) bo'yicha bog'lanadi. Kalit so'z HTML'i yo'q mavzu ham import qilinadi
("Kalit so'z mavjud emas"); HTML keyin qo'shilsa, importni qayta ishga
tushirish kifoya. HTML'i yo'q mavzu uchun kalit so'zlarni qo'lda berish mumkin:
`content-source/dayN/auto/<slug>.json` (docx matnidan aynan olingan bo'laklar,
bazada `source: "auto"`, ro'yxati `auto-keywords-<slug>.md` ga yoziladi).
Rasmlar WebP qilib `prisma/seed-data/images/` ga yoziladi (`npm run seed` ularni
`public/images/` ga ko'chiradi). Production bazaga import qilishdan oldin
`pg_dump` bilan zaxira oling.

**2. Video dars** — faqat backend'da, bitta qator:

`src/lessons/lessons.config.ts` → `LESSONS`:
`"day2-topic1": { videoId: "VIDEO_ID", durationSec: 1234 },`

- Kalit — mavzu ID'si. `durationSec` — videoning aniq davomiyligi (soniya);
  "ko'rildi" holati shunga qarab serverda hisoblanadi.
- `topicSlug` ixtiyoriy (standart — kalitning o'zi): shu dars ochadigan test banki.
- 1-kun mavzularida frontend'da `lessonId` allaqachon yozilgan — ular uchun
  yuqoridagi qatorning o'zi yetarli. Boshqa kunlarda
  `src/data/curriculum.ts` dagi mavzuga `lessonId: "dayN-topicM"` ham qo'shing.
- Video ID frontend kodiga hech qachon yozilmaydi: klient uni sessiya bilan
  `GET /lessons/:lessonId/video` orqali oladi.

Endpointlar (hammasi sessiya talab qiladi):
- `GET /lessons` — barcha darslar holati (kabinetdagi foizlar);
- `GET /lessons/:lessonId` — holat; xaritada yo'q dars — 404 `LESSON_NOT_FOUND`
  (frontend "video hali olinmagan" ekranini ko'rsatadi);
- `GET /lessons/:lessonId/video` — video ID;
- `POST /lessons/:lessonId/progress` — `{ position, maxPosition, watchedDelta }`.
  Server eng uzoq nuqtani hisobotlar orasidagi real vaqt × 2 (maksimal tezlik)
  + 2 s dan ortiq oshirmaydi. Foiz = eng uzoq nuqta / davomiylik; "ko'rildi" —
  ≥ 98% va oxirigacha yetilgan (faqat serverda).

Ikkalasi ham bo'lsa: mavzu sahifasida avval video, test esa video oxirigacha
ko'rilgandan keyin ochiladi (backend ham `GET /topics/:slug/questions` ni shu
vaqtgacha 403 `LESSON_NOT_COMPLETED` bilan yopadi). Faqat test bo'lsa — mavzu
bosilganda to'g'ridan-to'g'ri test boshlanadi. Faqat video bo'lsa — "Test
ishlash" tugmasi ko'rilgandan keyin "tez orada" modalini ochadi.

**Kontentni butunlay tozalash** (savollar, mavzular, saqlanganlar, imtihon
urinishlari, video progress; foydalanuvchilar qoladi):

```bash
npm run content:clear   # DATABASE_URL dagi bazada
```

## Savolni o'chirish, mavzu oqimi va progressni nollash

### Kun mavzusi savolini o'chirish (yumshoq)
- Admin: Kontent → mavzu → savol ostidagi "Savolni o'chirish" → tasdiqlash oynasi →
  `DELETE /admin/content/questions/:id` (AdminGuard, `content` ruxsati).
- Bazada `Question.deletedAt` va `deletedById` yoziladi; savol, variantlar, kalit
  so'zlar, natijalar va arxiv o'chirilmaydi. Audit: `AuditLog` (`question.deleted`,
  savol matni va to'liq nusxasi bilan).
- O'quvchi tomoni `STUDENT_QUESTION_WHERE` (`deletedAt: null`) orqali savolni
  darhol ko'rmaydi: mavzu testi, kalit so'zlar, savollar soni (`/topics/ready-counts`),
  random test va yakuniy imtihon puli, "Saqlanganlar". Boshlangan test 6 soat
  davomida javobni tekshira oladi (`DELETED_GRACE_MS`), random/yakuniy imtihon
  urinishlari savolni id bo'yicha oladi — buzilmaydi.
- **Tiklash** (UI yo'q, faqat bazada):
  ```sql
  -- qaysi savollar o'chirilgan:
  SELECT q.id, t.slug, q."order", q."deletedAt", q."deletedById", left(coalesce(q."textLatn", q.text), 80)
  FROM "Question" q JOIN "Topic" t ON t.id = q."topicId"
  WHERE q."deletedAt" IS NOT NULL ORDER BY q."deletedAt" DESC;
  -- tiklash:
  UPDATE "Question" SET "deletedAt" = NULL, "deletedById" = NULL WHERE id = '<savol id>';
  ```

### Kunlik mavzu oqimi: video → kalit so'zlar → test
- `User.topicFlowGatingEnabled = true` bo'lsa: test (`GET /topics/:slug/questions`)
  faqat video ko'rilgan (`LessonProgress.completedAt`) VA "Tanishib chiqdim"
  bosilgan (`TopicKeywordsView`, `POST /topics/:slug/keywords/viewed`) bo'lsa
  ochiladi; aks holda 403 `LESSON_NOT_COMPLETED` / `KEYWORDS_NOT_REVIEWED`
  (`flow: true`). Kalit so'zlar sahifasi video ko'rilmaguncha 403.
- "Video ko'rildi": eng uzoq nuqta >= 98% va oxirigacha yetilgan; oqim yoqilgan
  foydalanuvchida qo'shimcha — haqiqiy tomosha (`watchedSeconds`, real vaqt × 2
  bilan cheklangan) va eng uzoq nuqta >= 90%.
- `false` bo'lsa — eski qoida (har savolga "Tanishdim"). `unlockAll` — oqim talab qilinmaydi.
- Yangi foydalanuvchilar `true`; migratsiyadan oldingilar `false` → navbatdagi haftalik
  yangilanishda `true` (exempt'dan tashqari).

### Haftalik yangilanish (kengaytirilgan)
- Test natijalaridan tashqari video progress (`video_progress`) va kalit so'zlar
  progressi (`keywords_progress`) ham `WeeklyResultArchive`ga yoziladi, keyin
  nollanadi — hammasi bitta tranzaksiyada. `LessonProgress.firstCompletedAt`
  nollanmaydi (yakuniy imtihon qulfi va boshlangan testni tugatish uchun).
- `weeklyResetExempt` akkauntga video/kalit so'zlar va oqim bayrog'i hech qachon tegmaydi.

### Bitta foydalanuvchini nollash
- Admin: foydalanuvchi sahifasi → "Progressni to'liq nolga tushirish" ("NOLLASH") →
  `POST /admin/users/:id/progress-reset` (`dryRun` ham bor).
- Bir martalik `TESTER_RESET_ON_DEPLOY=true`: ishga tushishda ism/familiya/login
  aynan "tester" bo'lgan BITTA akkaunt nollanadi (`WeeklyReset.weekKey = "tester-reset"`,
  idempotent). Bir nechta yoki umuman topilmasa — hech narsa qilinmaydi, nomzodlar logga yoziladi.

## Bepul deploy: Render (API) + Supabase (Postgres)

### 1. Supabase'da Postgres yaratish

1. https://supabase.com → New Project.
2. Project tayyor bo'lgach: **Project Settings → Database → Connection
   string → URI** dan ulanish satrini oling (parolni albatta kiritilgan
   holatda nusxalang).
3. Bu qiymatni keyingi qadamda `DATABASE_URL` sifatida ishlatasiz.

### 2. Render'da Web Service yaratish

1. https://render.com → New → Web Service → GitHub repo'ni ulang.
2. **Root Directory**: `backend`
3. **Build Command**: `npm install && npx prisma migrate deploy && npm run build`
4. **Start Command**: `npm run start:prod`
5. **Environment Variables** (Render dashboard → Environment):
   - `DATABASE_URL` — Supabase'dan olingan ulanish satri
   - `ALLOWED_ORIGIN` — frontend domeningiz (masalan
     `https://pravatayyor.vercel.app`)
   - `PUBLIC_BASE_URL` — shu Render service'ning o'z URL'i (masalan
     `https://pravatayyor-api.onrender.com`) — seed skripti rasm URL'larini
     shundan yasaydi
   - `PORT` — Render buni avtomatik beradi, qo'lda kerak emas

### 3. Ma'lumotlarni import qilish

Render'da bitta martalik Shell/Job orqali (Render dashboard → Shell) yoki
lokal kompyuteringizdan `DATABASE_URL` va `PUBLIC_BASE_URL`ni Render/Supabase
qiymatlariga o'rnatib:

```bash
npm run seed
```

Bu rasmlarni `public/images/`ga yozadi — Render Free tarifda disk vaqtinchalik
(deploy'lar orasida saqlanmasligi mumkin), shuning uchun bu skriptni har bir
yangi deploy'dan keyin **build bosqichining bir qismi sifatida** ham
ishlatish tavsiya etiladi (masalan Build Command'ga `&& npm run seed`
qo'shib qo'yish) — skript idempotent, xavfsiz qayta ishga tushadi.

### 4. Tekshirish

```bash
curl https://<render-service>.onrender.com/topics/1-kun-2-mavzu-tartibga-soluvchining-ishoralari/questions
```

Javobda `correctOptionId` yoki `keyword` yo'qligiga ishonch hosil qiling.

## Muhit o'zgaruvchilari

| Nom | Tavsif |
|---|---|
| `DATABASE_URL` | Supabase Postgres ulanish satri |
| `ALLOWED_ORIGIN` | CORS uchun ruxsat etilgan frontend domen(lar), vergul bilan |
| `PORT` | Server porti (Render avtomatik beradi) |
| `PUBLIC_BASE_URL` | Seed skripti rasm URL'larini shu asosda yasaydi |
| `TESTER_RESET_ON_DEPLOY` | `true` — ishga tushishda bir marta "tester" akkauntini nollaydi (yuqoriga qarang). Standart `false`; ishlagandan keyin `false` qiling |

## Bilet rasmlari: watermark va sifat (2026-11-15)

- Rasm o'lchami o'zgarmaydi, qayta siqish yo'q: asl → xom RGB → tozalangan PNG → saytga lossless WebP
  (`ai-import/image-ops.ts`: `decodeRgb`, `makeMaster`, `makeVariants`; 800/1600 dan kattalargina kichraytiriladi).
- Watermark (`ai-import/watermark/clean.ts`): ma'lum "rulionline.uz" shabloni (`watermark/rulionline.ts` —
  yarim shaffof matn α-xaritasi + 60×60 logo, masshtab 1) rasmda qidiriladi va AYNAN harf/logo shaklida
  niqob olinadi (+2 px); boshqa (AI/qo'lda) qutilarda — quti ichidagi fondan ajralgan piksellar. Faqat niqob
  ichi patch-inpainting (`watermark/exemplar.ts`) bilan to'ldiriladi, chekkasi 2 px feather; niqobdan
  tashqari piksellar asl bilan bir xil (kodda tekshiriladi — farq bo'lsa xato).
- Storage: asl (`originalKey`) o'zgarmaydi; `-cleaned.png`, `-mask.png`, `-crop.png`, `-master.webp` alohida.
- Admin: savol kartasida "Oldin / Keyin", niqob, 300% zoom, "Original rasmni ishlat".
- Eski (saytdagi) rasmlar: "Yangi testlar" → "Saytdagi rasmlarni yangi usul bilan qayta ishlash"
  (`POST /admin/ai-imports/images/reprocess` `{ dryRun: true }` — faqat reja; `{ dryRun: false, limit }` —
  bo'laklab). Eski MediaAsset o'chirilmaydi, audit `ai_import.image_reprocessed` da eski URL bor
  (orqaga qaytarish: `Question.imageUrl/imageSmallUrl/imageAssetId` ni audit `before` qiymatiga qaytarish).
- Lokal sinov: `npm run images:watermark-check -- <rasmlar-papkasi> <natija-papkasi>` (oldin/keyin, 300% zoom,
  niqobdan tashqarida o'zgargan piksellar = 0 isboti).
