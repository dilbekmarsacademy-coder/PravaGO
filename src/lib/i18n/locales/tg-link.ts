// Telegram bot havolasi orqali saytda parol o'rnatish sahifasi (3 tilda).

export interface TgLinkTexts {
  titleRegister: string;
  titleReset: string;
  hello: (name: string) => string;
  desc: string;
  password: string;
  confirm: string;
  save: string;
  saving: string;
  checking: string;
  invalidTitle: string;
  invalidDesc: string;
  openBot: string;
  errors: { required: string; weak: string; mismatch: string; taken: string; restricted: string; generic: string };
  toLogin: string;
}

export const tgLinkUzLatn: TgLinkTexts = {
  titleRegister: "Parol o'rnating",
  titleReset: "Yangi parol o'rnating",
  hello: (n) => `Salom, ${n}!`,
  desc: "Telefon raqamingiz Telegram orqali tasdiqlandi. Saytga kirish uchun parol o'ylab toping.",
  password: "Parol",
  confirm: "Parolni takrorlang",
  save: "Saqlash va kirish",
  saving: "Saqlanmoqda…",
  checking: "Havola tekshirilmoqda…",
  invalidTitle: "Havola eskirgan",
  invalidDesc: "Havola 10 daqiqa amal qiladi va faqat bir marta ishlaydi. Botdan yangi havola oling.",
  openBot: "Botni ochish",
  errors: { required: "Maydonni to'ldiring", weak: "Parol talablarga javob bermaydi", mismatch: "Parollar mos kelmadi", taken: "Bu raqam allaqachon ro'yxatdan o'tgan — saytga kiring yoki parolni tiklang", restricted: "Akkaunt cheklangan. Admin bilan bog'laning", generic: "Saqlab bo'lmadi. Qayta urinib ko'ring" },
  toLogin: "Saytga kirish",
};

export const tgLinkUzCyrl: TgLinkTexts = {
  titleRegister: "Пароль ўрнатинг",
  titleReset: "Янги пароль ўрнатинг",
  hello: (n) => `Салом, ${n}!`,
  desc: "Телефон рақамингиз Telegram орқали тасдиқланди. Сайтга кириш учун пароль ўйлаб топинг.",
  password: "Пароль",
  confirm: "Паролни такрорланг",
  save: "Сақлаш ва кириш",
  saving: "Сақланмоқда…",
  checking: "Ҳавола текширилмоқда…",
  invalidTitle: "Ҳавола эскирган",
  invalidDesc: "Ҳавола 10 дақиқа амал қилади ва фақат бир марта ишлайди. Ботдан янги ҳавола олинг.",
  openBot: "Ботни очиш",
  errors: { required: "Майдонни тўлдиринг", weak: "Пароль талабларга жавоб бермайди", mismatch: "Пароллар мос келмади", taken: "Бу рақам аллақачон рўйхатдан ўтган — сайтга киринг ёки паролни тикланг", restricted: "Аккаунт чекланган. Админ билан боғланинг", generic: "Сақлаб бўлмади. Қайта уриниб кўринг" },
  toLogin: "Сайтга кириш",
};

export const tgLinkRu: TgLinkTexts = {
  titleRegister: "Установите пароль",
  titleReset: "Установите новый пароль",
  hello: (n) => `Здравствуйте, ${n}!`,
  desc: "Номер телефона подтверждён через Telegram. Придумайте пароль для входа на сайт.",
  password: "Пароль",
  confirm: "Повторите пароль",
  save: "Сохранить и войти",
  saving: "Сохранение…",
  checking: "Проверяем ссылку…",
  invalidTitle: "Ссылка устарела",
  invalidDesc: "Ссылка действует 10 минут и срабатывает только один раз. Получите новую в боте.",
  openBot: "Открыть бота",
  errors: { required: "Заполните поле", weak: "Пароль не соответствует требованиям", mismatch: "Пароли не совпадают", taken: "Этот номер уже зарегистрирован — войдите или восстановите пароль", restricted: "Аккаунт ограничен. Свяжитесь с администратором", generic: "Не удалось сохранить. Попробуйте ещё раз" },
  toLogin: "Войти на сайт",
};
