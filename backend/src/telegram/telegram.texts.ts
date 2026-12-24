// Bot matnlari (3 tilda). Bot parolni HECH QACHON so'ramaydi — parol faqat saytdagi sahifada.

import type { ExamStatus } from "../common/prices";

export type BotLang = "uz-latn" | "uz-cyrl" | "ru";
export const BOT_LANGS: BotLang[] = ["uz-latn", "uz-cyrl", "ru"];

export interface BotTexts {
  chooseLang: string;
  joinBoth: string;
  channelBtn: string;
  groupBtn: string;
  checkBtn: string;
  notMemberYet: string;
  tryLater: string;
  askPhone: string;
  phoneBtn: string;
  foreignContact: string;
  typedPhone: string;
  notUzPhone: string;
  phoneConfirmed: string;
  askFirstName: string;
  askLastName: string;
  badName: string;
  askExamStatus: string;
  examStatuses: Record<ExamStatus, string>;
  askConsent: string;
  offerBtn: string;
  agreeBtn: string;
  setPasswordRegister: string;
  setPasswordReset: string;
  setPasswordBtn: string;
  phoneTaken: string;
  loginBtn: string;
  resetBtn: string;
  registerBtn: string;
  notRegistered: string;
  accountLocked: string;
  registered: string;
  passwordChanged: string;
  cabinetBtn: string;
  passwordWarning: string;
  slowDown: string;
  unknown: string;
}

const LANG_PROMPT = "Tilni tanlang · Тилни танланг · Выберите язык";

export const BOT_TEXTS: Record<BotLang, BotTexts> = {
  "uz-latn": {
    chooseLang: LANG_PROMPT,
    joinBoth: "Davom etish uchun kanalimizga va savol-javob guruhimizga a'zo bo'ling, so'ng \"Tekshirish\"ni bosing.",
    channelBtn: "📢 Kanal",
    groupBtn: "💬 Guruh",
    checkBtn: "✅ Tekshirish",
    notMemberYet: "Siz hali kanal va guruhning ikkalasiga ham a'zo emassiz. A'zo bo'lib, yana \"Tekshirish\"ni bosing.",
    tryLater: "Hozir tekshirib bo'lmadi. Birozdan keyin urinib ko'ring.",
    askPhone: "Telefon raqamingizni pastdagi \"Raqamni yuborish\" tugmasi bilan yuboring.",
    phoneBtn: "📱 Raqamni yuborish",
    foreignContact: "Faqat o'zingizning raqamingizni \"Raqamni yuborish\" tugmasi bilan yuboring.",
    typedPhone: "Raqamni qo'lda yozmang — pastdagi \"Raqamni yuborish\" tugmasini bosing.",
    notUzPhone: "Faqat O'zbekiston raqami (+998) qabul qilinadi. Telegram'ga +998 raqamingiz bilan kiring.",
    phoneConfirmed: "✅ Telefon raqam tasdiqlandi.",
    askFirstName: "Ismingizni yozing:",
    askLastName: "Familiyangizni yozing:",
    badName: "Faqat harflardan iborat bo'lsin (60 belgigacha). Qayta yozing:",
    askExamStatus: "Imtihon holatingiz:",
    examStatuses: { "first-time": "Birinchi marta topshiraman", "failed-before": "Avval topshirganman", "license-revoked": "Guvohnomam bekor qilingan" },
    askConsent: "Ommaviy oferta va maxfiylik siyosatini o'qib chiqing. Rozimisiz?",
    offerBtn: "📄 Oferta",
    agreeBtn: "Roziman",
    setPasswordRegister: "Oxirgi qadam: saytda parol o'rnating. Havola 10 daqiqa amal qiladi va bir marta ishlaydi.",
    setPasswordReset: "Saytda yangi parol o'rnating. Havola 10 daqiqa amal qiladi va bir marta ishlaydi.",
    setPasswordBtn: "🔐 Parol o'rnatish",
    phoneTaken: "Bu raqam allaqachon ro'yxatdan o'tgan. Saytga kiring yoki parolni tiklang.",
    loginBtn: "Saytga kirish",
    resetBtn: "Parolni tiklash",
    registerBtn: "Ro'yxatdan o'tish",
    notRegistered: "Bu raqam ro'yxatdan o'tmagan. Ro'yxatdan o'tasizmi?",
    accountLocked: "Akkauntingiz cheklangan. Admin bilan bog'laning.",
    registered: "🎉 Muvaffaqiyatli ro'yxatdan o'tdingiz!",
    passwordChanged: "🔐 Parol yangilandi. Boshqa qurilmalardagi seanslar yopildi.",
    cabinetBtn: "Kabinetga o'tish",
    passwordWarning: "⚠️ Parolni botga yozmang! Xabaringiz o'chirildi. Parol faqat saytda kiritiladi — agar bu haqiqiy parolingiz bo'lsa, uni almashtiring.",
    slowDown: "Juda ko'p so'rov. Bir daqiqadan keyin urinib ko'ring.",
    unknown: "Boshlash uchun /start ni bosing.",
  },
  "uz-cyrl": {
    chooseLang: LANG_PROMPT,
    joinBoth: "Давом этиш учун каналимизга ва савол-жавоб гуруҳимизга аъзо бўлинг, сўнг \"Текшириш\"ни босинг.",
    channelBtn: "📢 Канал",
    groupBtn: "💬 Гуруҳ",
    checkBtn: "✅ Текшириш",
    notMemberYet: "Сиз ҳали канал ва гуруҳнинг иккаласига ҳам аъзо эмассиз. Аъзо бўлиб, яна \"Текшириш\"ни босинг.",
    tryLater: "Ҳозир текшириб бўлмади. Бироздан кейин уриниб кўринг.",
    askPhone: "Телефон рақамингизни пастдаги \"Рақамни юбориш\" тугмаси билан юборинг.",
    phoneBtn: "📱 Рақамни юбориш",
    foreignContact: "Фақат ўзингизнинг рақамингизни \"Рақамни юбориш\" тугмаси билан юборинг.",
    typedPhone: "Рақамни қўлда ёзманг — пастдаги \"Рақамни юбориш\" тугмасини босинг.",
    notUzPhone: "Фақат Ўзбекистон рақами (+998) қабул қилинади. Telegram'га +998 рақамингиз билан киринг.",
    phoneConfirmed: "✅ Телефон рақам тасдиқланди.",
    askFirstName: "Исмингизни ёзинг:",
    askLastName: "Фамилиянгизни ёзинг:",
    badName: "Фақат ҳарфлардан иборат бўлсин (60 белгигача). Қайта ёзинг:",
    askExamStatus: "Имтиҳон ҳолатингиз:",
    examStatuses: { "first-time": "Биринчи марта топшираман", "failed-before": "Аввал топширганман", "license-revoked": "Гувоҳномам бекор қилинган" },
    askConsent: "Оммавий оферта ва махфийлик сиёсатини ўқиб чиқинг. Розимисиз?",
    offerBtn: "📄 Оферта",
    agreeBtn: "Розиман",
    setPasswordRegister: "Охирги қадам: сайтда пароль ўрнатинг. Ҳавола 10 дақиқа амал қилади ва бир марта ишлайди.",
    setPasswordReset: "Сайтда янги пароль ўрнатинг. Ҳавола 10 дақиқа амал қилади ва бир марта ишлайди.",
    setPasswordBtn: "🔐 Пароль ўрнатиш",
    phoneTaken: "Бу рақам аллақачон рўйхатдан ўтган. Сайтга киринг ёки паролни тикланг.",
    loginBtn: "Сайтга кириш",
    resetBtn: "Паролни тиклаш",
    registerBtn: "Рўйхатдан ўтиш",
    notRegistered: "Бу рақам рўйхатдан ўтмаган. Рўйхатдан ўтасизми?",
    accountLocked: "Аккаунтингиз чекланган. Админ билан боғланинг.",
    registered: "🎉 Муваффақиятли рўйхатдан ўтдингиз!",
    passwordChanged: "🔐 Пароль янгиланди. Бошқа қурилмалардаги сеанслар ёпилди.",
    cabinetBtn: "Кабинетга ўтиш",
    passwordWarning: "⚠️ Паролни ботга ёзманг! Хабарингиз ўчирилди. Пароль фақат сайтда киритилади — агар бу ҳақиқий паролингиз бўлса, уни алмаштиринг.",
    slowDown: "Жуда кўп сўров. Бир дақиқадан кейин уриниб кўринг.",
    unknown: "Бошлаш учун /start ни босинг.",
  },
  ru: {
    chooseLang: LANG_PROMPT,
    joinBoth: "Чтобы продолжить, подпишитесь на наш канал и вступите в группу вопросов и ответов, затем нажмите «Проверить».",
    channelBtn: "📢 Канал",
    groupBtn: "💬 Группа",
    checkBtn: "✅ Проверить",
    notMemberYet: "Вы ещё не состоите и в канале, и в группе. Вступите и снова нажмите «Проверить».",
    tryLater: "Сейчас не удалось проверить. Попробуйте чуть позже.",
    askPhone: "Отправьте номер телефона кнопкой «Отправить номер» ниже.",
    phoneBtn: "📱 Отправить номер",
    foreignContact: "Отправьте только свой номер кнопкой «Отправить номер».",
    typedPhone: "Не вводите номер вручную — нажмите кнопку «Отправить номер» ниже.",
    notUzPhone: "Принимаются только номера Узбекистана (+998). Войдите в Telegram с номером +998.",
    phoneConfirmed: "✅ Номер телефона подтверждён.",
    askFirstName: "Напишите ваше имя:",
    askLastName: "Напишите вашу фамилию:",
    badName: "Только буквы (до 60 символов). Напишите ещё раз:",
    askExamStatus: "Ваш статус экзамена:",
    examStatuses: { "first-time": "Сдаю впервые", "failed-before": "Уже сдавал(а)", "license-revoked": "Права аннулированы" },
    askConsent: "Ознакомьтесь с публичной офертой и политикой конфиденциальности. Согласны?",
    offerBtn: "📄 Оферта",
    agreeBtn: "Согласен(на)",
    setPasswordRegister: "Последний шаг: установите пароль на сайте. Ссылка действует 10 минут и срабатывает один раз.",
    setPasswordReset: "Установите новый пароль на сайте. Ссылка действует 10 минут и срабатывает один раз.",
    setPasswordBtn: "🔐 Установить пароль",
    phoneTaken: "Этот номер уже зарегистрирован. Войдите на сайт или восстановите пароль.",
    loginBtn: "Войти на сайт",
    resetBtn: "Восстановить пароль",
    registerBtn: "Зарегистрироваться",
    notRegistered: "Этот номер не зарегистрирован. Зарегистрироваться?",
    accountLocked: "Ваш аккаунт ограничен. Свяжитесь с администратором.",
    registered: "🎉 Вы успешно зарегистрировались!",
    passwordChanged: "🔐 Пароль обновлён. Сеансы на других устройствах закрыты.",
    cabinetBtn: "Перейти в кабинет",
    passwordWarning: "⚠️ Не пишите пароль боту! Сообщение удалено. Пароль вводится только на сайте — если это ваш настоящий пароль, смените его.",
    slowDown: "Слишком много запросов. Попробуйте через минуту.",
    unknown: "Чтобы начать, нажмите /start.",
  },
};
