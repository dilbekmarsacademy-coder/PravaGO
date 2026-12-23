# PravaIshonch v2 — talablar

Manba: mijoz spetsifikatsiyasi (2026-12-23). Bu hujjat talablarni to'liq, o'zgartirmasdan qayd etadi;
texnik tahlil va qarorlar — `docs/v2-tahlil.md`.

Umumiy qoidalar:
- Mavjud foydalanuvchilar, obunalar, to'lovlar va natijalar yo'qolmaydi.
- Prisma o'zgarishlari faqat qo'shuvchi (ustun yoki jadval o'chirilmaydi).
- Dizayn PravaIshonchning o'ziniki: to'q fon, oltin/olovrang aksent. Hammasi telefonda ham qulay.
- Har bosqich alohida va orqaga qaytariladigan qilib chiqariladi.

## 1. Bosh sahifa
- "Kursga yozilish" va "Men shu yerda o'qiyman" tugmalari olib tashlanadi.
- Tepada (header) ikkita tugma: **"Kirish"** va **"Boshlash"**.
- Kirmagan foydalanuvchi uchun sahifadagi **barcha harakat tugmalari** bitta kirish oynasini ochadi (telefon + parol).
- Oferta va maxfiylik havolalari avvalgidek ishlaydi.
- Admin kirishi (`/admin/login`) o'zgarmaydi.

## 2. Ro'yxatdan o'tish
- Maydonlar: ism, telefon, parol, parol tasdig'i, imtihon holati, oferta roziligi.
- Imtihon holati: **birinchi marta** / **oldin topshirgan** / **pravadan mahrum bo'lgan**.
- Captcha yo'q, lekin rate limit bor.
- Parol: kamida 8 belgi, katta va kichik harf, raqam. "Parolni hech kimga aytmang" ogohlantirishi.
- Telefon `+998` formatida tekshiriladi.
- Raqam band bo'lsa — xabar (alohida xato kodi `PHONE_TAKEN`) va **"Akkauntga kirish"** tugmasi.
- Saytdagi ro'yxatdan o'tish oynasi mavjud raqamga **hech qachon** parol qo'ymaydi (akkauntni birov egallab olmasin).
  Parolsiz ro'yxatdan o'tgan foydalanuvchi parolni Telegram bot yoki admin orqali oladi (qaror 2).
- Anonim seansdagi faollik (video, test, saqlanganlar) ro'yxatdan o'tganda saqlanadi.
- Muvaffaqiyatdan keyin kabinet ochiladi.
- Pastida: **"Telegram bot orqali oson ro'yxatdan o'ting"**.

## 3. Parolni unutdingizmi
- Telefon so'ralmaydi.
- Ikki tugma:
  - **"Adminga bog'lanish"** — `https://t.me/MuhammadUmar_Golibjon` (sozlamadan o'zgaradi);
  - **"Telegram orqali tiklash"** (bot).

## 4. Telegram bot
- Avval guruh va kanalga a'zolik tekshiriladi:
  - guruh: `https://t.me/+94zkRUIu-X5kODBi`
  - kanal: `https://t.me/+lOb0V7gZkgpjMDdi`
- Telefon faqat Telegram **"Raqamni yuborish"** tugmasi (contact) bilan olinadi; `contact.user_id` yuboruvchining o'ziniki ekani tekshiriladi.
- **Parol chatda yozilmaydi** (qaror 3). Raqam Telegram kontakti bilan tasdiqlangach, bot saytdagi
  **parol o'rnatish sahifasiga bir martalik, 10 daqiqalik havola** beradi.
- Ro'yxatdan o'tish: ism → imtihon holati → (havola) saytda parol va tasdig'i → muvaffaqiyat xabari → kabinet.
- Tiklash: raqam bazada bo'lsa — havola orqali saytda yangi parol qo'yiladi va **eski seanslar yopiladi**;
  bo'lmasa — saytda ro'yxatdan o'tishga yuboriladi.
- Eski parol hech qachon yuborilmaydi; bazada faqat parol xeshi va havola tokenining xeshi saqlanadi; parol va token logga tushmaydi.
- Webhook **secret token** bilan himoyalanadi.
- Bot: `@pravaishonch_bot`; guruh va kanalda admin. Token va chat ID'lar env orqali (foydalanuvchi o'zi kiritadi).

## 5. Kabinet
- Yon menyu; til: Lotin / Kirill / Rus; tun/kun rejimi; ism-familiya; "Chiqish".
- Bo'limlar:
  1. Mavzu bo'yicha bilimimni sinash
  2. Mening natijalarim
  3. Imtihon topshirish
  4. Mening xato savollarim
  5. Qoidalar va belgilar
  6. Imtihonda tushgan savol
  7. Obuna sotib olish
  8. Profil
  9. Referal
  10. Bilimlar jangi
- Tepada: **"Savol-javob guruhi"** va **"Obuna sotib olish"**.
- Google Play, App Store, Windows/macOS/Linux tugmalari bosilsa — "Hozircha ishga tushmagan".
- Hisoblagichlar: sevimli savollar, xato savollar, saytdagi jami savollar.
- Test bot tugmasi yo'q.

## 6. Obunasiz foydalanuvchi
- Mavzu bo'yicha test va random test — qulflangan.
- Biletlar ro'yxati ko'rinadi, lekin bosilsa "obuna kerak" xabari va tariflar sahifasi.
- Cheklov **backendda ham** tekshiriladi.
- Obunachilar uchun 7 kunlik kurs, videolar va yakuniy imtihon saqlanadi.

## 7. Imtihon topshirish
- Bepul **1 marta** (soni sozlamadan o'zgaradi).
- 30 savol, 30 daqiqa; vaqtni **server** hisoblaydi.
- Izoh va to'g'ri javob test paytida brauzerga yuborilmaydi.
- Yakunlashdan oldin tasdiq.
- Natija (ball, vaqt, sana) → "Mening natijalarim"; xatolar → "Mening xato savollarim".
- Imtihon topshirmagan bo'lsa — "Oldin imtihon topshiring".
- Skrinshotga qarshi: ekranda foydalanuvchi raqamining xira belgisi (watermark); nusxalash va chop etish yopiq.

## 8. Qoidalar va belgilar
- O'zbekiston yo'l harakati qoidalari (boblar bo'yicha), yo'l belgilari (guruhlar bo'yicha), jarimalar (qidiruv bilan).
- Manba faqat rasmiy — lex.uz; boshqa saytlardan matn yoki rasm olinmaydi.

## 9. Imtihonda tushgan savol
- Foydalanuvchi yuboradi: til, toifa, sana, savol matni, variantlar, to'g'ri javob yoki "bilmayman", izoh. Rasm yo'q.
- Admin panelda "Imtihonda tushgan savollar" bo'limi.
- "Mening yuborgan savollarim" yangi oynada ochiladi; bo'sh bo'lsa tegishli yozuv chiqadi.

## 10. Obuna
- Tariflar (Payme/Click oqimi o'zgarmaydi).
- To'lov tarixi: sana, usul, summa, holat.
- Taklif va murojaat (admin Telegrami), savol-javob guruhi.

## 11. Profil
- Faqat avatar o'zgaradi.
- Ko'rinadi: imtihon holati, obuna holati va tugash sanasi, faol seanslar (qachon kirgan, qancha vaqtdan beri).

## 12. Referal
- Shaxsiy havola, nusxalash.
- Qo'shilganlar va to'lov qilganlar soni hamda ro'yxati.
- Hozircha pul yoki bonus yo'q, lekin ma'lumot modeli kelajakda bonus qo'shishga imkon beradi.

## 13. Bilimlar jangi
- Top 10 va Top 100; yechilgan testlar, sarflangan vaqt, onlayn/oflayn.
- Telefon ko'rsatilmaydi — faqat ism va familiyaning bosh harfi.

## 14. Ma'lumotlar va dizayn
- Haftalik reset yangi natijalar, xatolar va reyting tarixiga tegmaydi.
- Mavjud foydalanuvchilar, obunalar, to'lovlar va natijalar yo'qolmaydi.
- Dizayn: to'q fon, oltin/olovrang aksent; mobil uchun qulay.

## Qarorlar (mijoz, 2026-12-23)
1. **Markaz o'quvchilari** login maydonisiz, yagona oynadan **telefon + parol** bilan kiradi. Yagona qurilma
   qoidasi va bloklash qoladi. Yopilmagan markaz o'quvchisining huquqi **faol obunaga teng**.
2. **Parolsiz** ro'yxatdan o'tgan foydalanuvchi parolni Telegram bot orqali yoki admin yordamida oladi.
   Saytdagi ro'yxatdan o'tish oynasi mavjud raqamga **hech qachon** parol qo'ymaydi.
3. **Botda parol chatda yozilmaydi**: kontakt bilan tasdiqlangach, saytdagi parol o'rnatish sahifasiga
   bir martalik, 10 daqiqalik havola (2- va 4-talablar shunga moslandi).
4. **Bot**: `@pravaishonch_bot`, guruh va kanalda admin. Token va chat ID'lar env orqali — foydalanuvchi o'zi kiritadi.
5. **Imtihon**: chiqarilgan biletlardan tasodifiy 30 savol; bepul 1 marta, obunachi va markaz o'quvchisiga cheksiz.
   Toifalar: A, B, C, D, BE, CE, DE — ro'yxat bitta joydan o'zgaradi.
   **Reyting**: yakunlangan testlar soni, teng bo'lsa to'g'ri javoblar soni; savollarining kamida yarmiga
   javob berilmagan test hisobga olinmaydi.
6. **Sinov muhiti**: alohida staging backend loyihasi va faqat sxema ko'chirilgan alohida baza. Unga faqat
   savollar, variantlar va rasmlar ko'chiriladi; foydalanuvchi va to'lov ma'lumotlari ko'chirilmaydi.
7. **Dizayn**: to'q fon, olovrang va oltin; moviy aksent oltinga almashadi (frontend bosqichida).
8. **Familiya majburiy** (ro'yxatdan o'tishda ism ham, familiya ham kiritiladi).
9. **Staging rasmlari**: staging bazasidagi rasm yozuvlari production rasmlariga (faqat o'qish) havola bo'lib qoladi;
   alohida bucket ochilmaydi.
10. **Anonim progress**: telefon + parol bilan kirishda shu qurilmadagi anonim progress akkauntga **qo'shilmaydi**
    (ro'yxatdan o'tishda esa toza anonim foydalanuvchi akkauntga aylanadi — 1-bosqichdagidek).
11. **Admin parol**: admin oddiy (o'zi ro'yxatdan o'tgan) foydalanuvchiga ham vaqtinchalik parol bera oladi —
    parol bir marta ko'rsatiladi, eski seanslar yopiladi, audit logda parol yo'q.
12. **Tartib**: avval frontenddagi kirish oynasi, keyin Telegram bot. Bot tugmalari bot tayyor bo'lguncha
    `NEXT_PUBLIC_TELEGRAM_BOT_ENABLED` bilan yopiq.
13. **IP cheklovlari** (2-bosqich): kirish — IP bo'yicha 15 daqiqada 100 ta xato, ro'yxatdan o'tish — IP bo'yicha
    soatiga 100 ta urinish. Telefon bo'yicha cheklov o'zgarmaydi (5 ta / 15 daqiqa).
14. **Parolsiz eski foydalanuvchilar** (3-bosqich): admin bergan vaqtinchalik parol bilan kiradi; bot tayyor
    bo'lgach — bot orqali ham.
15. **Eski lug'at kalitlari** (`registerModal`, `kabinet.header` va h.k.) oxirgi bosqichda tozalanadi.
16. **Staging deploy**: alohida Vercel loyihasi, `vercel deploy --prod` bilan; o'zgaruvchilar shu loyihaning
    **Production** muhitida. Bunday deploy'da `VERCEL_ENV=production`, shuning uchun
    `scripts/vercel-build.mjs` → `shouldMigrate()` migratsiya va seed'ni o'zi ishga tushiradi —
    **`STAGING_DB_MIGRATIONS` kerak emas** (koddan tasdiqlandi; u faqat staging *preview* deploy uchun).
17. **Tarif huquqlari** (3-bosqich, tariflar sahifasidagi va'dalarga mos; cheklov backendda):
    - **Standart**: testlar, biletlar, mavzu va random testlar, imtihon rejimi (yakuniy imtihon), xatolar, natijalar;
      **videodarslar yo'q** (`GET /lessons/:id/video` → 403 `VIDEO_NOT_INCLUDED`). Kurs testi videoga bog'lanmaydi
      (mavzu bo'yicha trenirovka orqali kiradi); kalit so'zlar bilan tanishish bosqichi qoladi.
    - **Premium**: Standart + videodarslar (test video ko'rilgandan keyin — avvalgidek).
    - **Mentor**: Premium + jonli dars (admin qo'lda biriktiradi — `mentorAssignedAt`).
    - **Markaz o'quvchisi**: hozirgi to'liq huquq saqlanadi. Admin qo'lda tasdiqlagan to'lov — Premium narxida, to'liq huquq.
    - **Obunasiz**: kabinet ochiladi (sevimlilar, biletlar ro'yxati, profil, obuna sahifasi); pullik bo'limlar qulf bilan,
      bosilsa "Bu bo'lim uchun obuna kerak" oynasi. `/tolov` ga majburan yuborilmaydi.

## Qarorlar (4-bosqich, 2026-12-23)
- **Trenirovka**: kalit so'zlar bosqichi yo'q — savol darhol ochiladi. 7 kunlik kursda kalit so'zlar bosqichi saqlanadi.
- **`staging:copy-content --apply`**: staging bazasidagi kontentni almashtiradi va staging'dagi natijalarni
  (urinishlar, saqlanganlar) o'chirishi mumkin. Production'ga tegmaydi.
- **Staging cron'lari** qoladi. Haftalik reset o'z sozlamasi (jadval boshlanish sanasi) bo'lmasa hech narsa qilmaydi.
- **Imtihon topshirish** (`/kabinet/imtihon-topshirish`):
  - savollar faqat chiqarilgan biletlar guruhidan, matn/variant/rasm bo'yicha takrorsiz, tasodifiy;
    boshlanganda savol, variantlar, izoh va to'g'ri javob nusxalanadi — keyingi tahrir natijani o'zgartirmaydi;
  - admin sozlamasi (`/admin/mock-exam`): savollar soni (30), vaqt (30 daqiqa), bepul urinishlar (1), o'tish chegarasi (27);
    o'zgarish faqat yangi urinishlarga qo'llanadi va tarixga yoziladi;
  - obunasizga bepul urinish soni bo'yicha, keyin "obuna kerak" oynasi; obunachi va kirishi ochiq markaz o'quvchisi — cheksiz;
  - bitta faol urinish (bazada qisman unique indeks) — ikki marta bosish yoki ikkinchi qurilma 409 oladi va o'sha urinishga o'tadi;
  - vaqt serverda; muddat o'tgach urinish o'zi yakunlanadi, kechikkan javob 409 `MOCK_EXAM_TIME_UP`;
  - imtihon davomida to'g'ri javob, izoh va kalit so'z API'dan qaytmaydi; tahlilda to'g'ri javob hammaga, izoh faqat obunachiga;
  - "Testni yakunlash" — javobsizlar xato hisoblanadi;
  - ekran: telefon va qisqa ID bilan xira suv belgisi, nusxalash/o'ng tugma/chop etish yopiq, sahifadan chiqilganda savol xiralashadi.
    Skrinshotdan to'liq himoya va'da qilinmaydi.
- **Mening natijalarim / Mening xato savollarim**: faqat yakunlangan imtihonlardan. Xato savollar — xato va javobsiz,
  bir savol bir marta (eng oxirgi urinish). Haftalik, foydalanuvchi va to'liq reset bu jadvallarga tegmaydi.
- **Bosh sahifa**: haqiqiy bo'lmagan namuna sharhlar olib tashlandi; sharhlar faqat haqiqiy o'quvchilardan qo'shiladi.

## Ish tartibi (mijoz shartlari)
- Hozircha faqat tahlil va hujjat; kod yozish tasdiqdan keyin.
- Deploy, push, migratsiya, production bazaga yozish — faqat alohida yozma tasdiq bilan.
- Env qiymatlari va maxfiy kalitlar hech qayerda chiqarilmaydi.
