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
- Raqam band bo'lsa — xabar va **"Akkauntga kirish"** tugmasi.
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
- Ro'yxatdan o'tish: ism → imtihon holati → parol → tasdiq → muvaffaqiyat xabari → kabinetga **bir martalik, qisqa muddatli** havola.
- Tiklash: raqam bazada bo'lsa — yangi parol qo'yiladi va **eski seanslar yopiladi**; bo'lmasa — saytda ro'yxatdan o'tishga yuboriladi.
- Eski parol hech qachon yuborilmaydi.
- Parol yozilgan xabar **darhol o'chiriladi**, logga tushmaydi, faqat hash saqlanadi.
- Webhook **secret token** bilan himoyalanadi.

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

## Ish tartibi (mijoz shartlari)
- Hozircha faqat tahlil va hujjat; kod yozish tasdiqdan keyin.
- Deploy, push, migratsiya, production bazaga yozish — faqat alohida yozma tasdiq bilan.
- Env qiymatlari va maxfiy kalitlar hech qayerda chiqarilmaydi.
