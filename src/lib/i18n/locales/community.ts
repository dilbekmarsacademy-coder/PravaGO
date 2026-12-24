// v2 5-bosqich matnlari (3 tilda): imtihonda tushgan savollar, referal, Bilimlar jangi, avatar.

import type { Locale } from "../dictionary";

export interface CommunityTexts {
  nav: { group: string; examQuestions: string; referral: string; battle: string };
  reports: {
    title: string;
    desc: string;
    tabSend: string;
    tabMine: string;
    language: string;
    languages: Record<Locale, string>;
    category: string;
    examDate: string;
    text: string;
    textPlaceholder: string;
    noImage: string;
    options: string;
    option: (n: number) => string;
    addOption: string;
    removeOption: (n: number) => string;
    correct: string;
    dontKnow: string;
    comment: string;
    submit: string;
    sending: string;
    sent: string;
    today: (n: number, limit: number) => string;
    empty: string;
    emptyCta: string;
    sentAt: (date: string) => string;
    examOn: (date: string) => string;
    correctMark: string;
    unknownAnswer: string;
    adminNote: string;
    statuses: Record<"sent" | "reviewing" | "added" | "rejected", string>;
    errors: {
      text: string;
      options: string;
      optionsDuplicate: string;
      correct: string;
      date: string;
      future: string;
      limit: string;
      generic: string;
      notRegistered: string;
    };
  };
  referral: {
    title: string;
    desc: string;
    link: string;
    copy: string;
    copied: string;
    copyFailed: string;
    joined: string;
    paid: string;
    list: string;
    empty: string;
    statusPaid: string;
    statusJoined: string;
    noBonus: string;
    loadError: string;
  };
  battle: {
    title: string;
    desc: string;
    top10: string;
    top100: string;
    rank: string;
    participant: string;
    tests: string;
    correct: string;
    time: string;
    online: string;
    offline: string;
    you: string;
    yourPlace: string;
    notRanked: string;
    hidden: string;
    join: string;
    joinDesc: string;
    joined: string;
    joinFailed: string;
    registerNote: string;
    empty: string;
    rules: string;
    updated: string;
    loadError: string;
    duration: (sec: number) => string;
  };
  avatar: {
    title: string;
    desc: string;
    upload: string;
    replace: string;
    remove: string;
    uploading: string;
    uploaded: string;
    removed: string;
    errors: { type: string; size: string; image: string; generic: string };
    hideTitle: string;
    hideDesc: string;
    hideSaved: (hidden: boolean) => string;
  };
}

const latnDuration = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h} soat ${m} daq` : `${m} daq`;
};
const cyrlDuration = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h} соат ${m} дақ` : `${m} дақ`;
};
const ruDuration = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h} ч ${m} мин` : `${m} мин`;
};

const LANGS: Record<Locale, string> = { "uz-latn": "O'zbekcha (lotin)", "uz-cyrl": "Ўзбекча (кирилл)", ru: "Русский" };

export const communityUzLatn: CommunityTexts = {
  nav: { group: "Hamjamiyat", examQuestions: "Imtihonda tushgan savol", referral: "Do'stlarni taklif qilish", battle: "Bilimlar jangi" },
  reports: {
    title: "Imtihonda tushgan savol",
    desc: "Imtihonda tushgan, lekin saytda yo'q savolni yuboring. Admin ko'rib chiqib, bazaga qo'shadi.",
    tabSend: "Savol yuborish",
    tabMine: "Mening yuborgan savollarim",
    language: "Savol tili",
    languages: LANGS,
    category: "Toifa",
    examDate: "Imtihon sanasi",
    text: "Savol matni",
    textPlaceholder: "Savolni imtihondagidek yozing",
    noImage: "Rasm yuborilmaydi — rasmdagi vaziyatni so'z bilan tushuntiring.",
    options: "Javob variantlari",
    option: (n) => `${n}-variant`,
    addOption: "Variant qo'shish",
    removeOption: (n) => `${n}-variantni o'chirish`,
    correct: "To'g'ri javob",
    dontKnow: "To'g'ri javobni bilmayman",
    comment: "Izoh (ixtiyoriy)",
    submit: "Yuborish",
    sending: "Yuborilmoqda…",
    sent: "Savol yuborildi. Rahmat!",
    today: (n, limit) => `Bugun yuborilgan: ${n}/${limit}`,
    empty: "Siz hali savol yubormagansiz",
    emptyCta: "Savol yuborish",
    sentAt: (d) => `Yuborilgan: ${d}`,
    examOn: (d) => `Imtihon: ${d}`,
    correctMark: "to'g'ri",
    unknownAnswer: "To'g'ri javob ko'rsatilmagan",
    adminNote: "Admin izohi",
    statuses: { sent: "Yuborildi", reviewing: "Ko'rib chiqilmoqda", added: "Qo'shildi", rejected: "Rad etildi" },
    errors: {
      text: "Savol matnini to'liq yozing",
      options: "2 tadan 6 tagacha variant kiriting, bo'sh qoldirmang",
      optionsDuplicate: "Variantlar takrorlanmasin",
      correct: "To'g'ri javobni tanlang yoki \"bilmayman\"ni belgilang",
      date: "Imtihon sanasini kiriting",
      future: "Imtihon sanasi kelajakda bo'lishi mumkin emas",
      limit: "Bugungi limit tugadi: bir kunda 10 tagacha savol yuborish mumkin",
      generic: "Yuborilmadi. Birozdan keyin qayta urinib ko'ring",
      notRegistered: "Savol yuborish uchun ro'yxatdan o'ting",
    },
  },
  referral: {
    title: "Do'stlarni taklif qilish",
    desc: "Shaxsiy havolangizni do'stlaringizga yuboring. Havola orqali ro'yxatdan o'tganlar shu yerda ko'rinadi.",
    link: "Sizning havolangiz",
    copy: "Nusxalash",
    copied: "Havola nusxalandi",
    copyFailed: "Nusxalab bo'lmadi — havolani qo'lda belgilang",
    joined: "Qo'shilganlar",
    paid: "To'lov qilganlar",
    list: "Taklif qilinganlar",
    empty: "Havolangiz orqali hali hech kim ro'yxatdan o'tmagan",
    statusPaid: "To'lov qilgan",
    statusJoined: "Ro'yxatdan o'tgan",
    noBonus: "Hozircha taklif uchun bonus yoki pul berilmaydi.",
    loadError: "Ma'lumot yuklanmadi. Sahifani yangilang",
  },
  battle: {
    title: "Bilimlar jangi",
    desc: "Eng ko'p imtihon yakunlagan o'quvchilar reytingi.",
    top10: "Top 10",
    top100: "Top 100",
    rank: "O'rin",
    participant: "Ishtirokchi",
    tests: "Testlar",
    correct: "To'g'ri",
    time: "Vaqt",
    online: "Onlayn",
    offline: "Oflayn",
    you: "Siz",
    yourPlace: "Sizning o'rningiz",
    notRanked: "Siz hali reytingda yo'qsiz: bilet, mavzu testi, random test yoki imtihonni savollarning kamida yarmiga javob berib yakunlang.",
    hidden: "O'rningizni faqat o'zingiz ko'rasiz — reytingda ismingiz chiqmaydi.",
    join: "Reytingda qatnashish",
    joinDesc: "Qatnashsangiz, ismingiz va familiyangizning bosh harfi hammaga ko'rinadi. Istalgan payt profilda o'chirish mumkin.",
    joined: "Endi reytingda ko'rinasiz. Ro'yxat 2 daqiqada yangilanadi",
    joinFailed: "Saqlanmadi. Qayta urinib ko'ring",
    registerNote: "Ismingiz va familiyangizning bosh harfi \"Bilimlar jangi\" reytingida ko'rinadi. Buni profilda o'chirish mumkin.",
    empty: "Reyting hali bo'sh",
    rules: "Tartib: yakunlangan testlar soni (biletlar, mavzu testlari, random testlar va imtihonlar), teng bo'lsa — to'g'ri javoblar, keyin kamroq vaqt. Bitta bilet yoki mavzu testi kuniga bir marta hisoblanadi. Savollarning yarmidan kamiga javob berilgan yoki juda tez yechilgan urinish hisoblanmaydi.",
    updated: "Ro'yxat har 2 daqiqada yangilanadi",
    loadError: "Reyting yuklanmadi. Birozdan keyin qayta urinib ko'ring",
    duration: latnDuration,
  },
  avatar: {
    title: "Avatar",
    desc: "JPG, PNG yoki WebP, 5 MB gacha. Rasm 256×256 o'lchamga keltiriladi, joylashuv va boshqa ma'lumotlar o'chiriladi.",
    upload: "Rasm yuklash",
    replace: "Almashtirish",
    remove: "O'chirish",
    uploading: "Yuklanmoqda…",
    uploaded: "Avatar saqlandi",
    removed: "Avatar o'chirildi",
    errors: { type: "Faqat JPG, PNG yoki WebP rasm", size: "Rasm 5 MB dan oshmasin", image: "Rasm o'qilmadi — boshqa fayl tanlang", generic: "Saqlanmadi. Qayta urinib ko'ring" },
    hideTitle: "Reytingda ko'rinmaslik",
    hideDesc: "Yoqilsa, \"Bilimlar jangi\" ro'yxatida ismingiz chiqmaydi.",
    hideSaved: (h) => (h ? "Endi reytingda ko'rinmaysiz" : "Endi reytingda ko'rinasiz"),
  },
};

export const communityUzCyrl: CommunityTexts = {
  nav: { group: "Ҳамжамият", examQuestions: "Имтиҳонда тушган савол", referral: "Дўстларни таклиф қилиш", battle: "Билимлар жанги" },
  reports: {
    title: "Имтиҳонда тушган савол",
    desc: "Имтиҳонда тушган, лекин сайтда йўқ саволни юборинг. Админ кўриб чиқиб, базага қўшади.",
    tabSend: "Савол юбориш",
    tabMine: "Менинг юборган саволларим",
    language: "Савол тили",
    languages: LANGS,
    category: "Тоифа",
    examDate: "Имтиҳон санаси",
    text: "Савол матни",
    textPlaceholder: "Саволни имтиҳондагидек ёзинг",
    noImage: "Расм юборилмайди — расмдаги вазиятни сўз билан тушунтиринг.",
    options: "Жавоб вариантлари",
    option: (n) => `${n}-вариант`,
    addOption: "Вариант қўшиш",
    removeOption: (n) => `${n}-вариантни ўчириш`,
    correct: "Тўғри жавоб",
    dontKnow: "Тўғри жавобни билмайман",
    comment: "Изоҳ (ихтиёрий)",
    submit: "Юбориш",
    sending: "Юборилмоқда…",
    sent: "Савол юборилди. Раҳмат!",
    today: (n, limit) => `Бугун юборилган: ${n}/${limit}`,
    empty: "Сиз ҳали савол юбормагансиз",
    emptyCta: "Савол юбориш",
    sentAt: (d) => `Юборилган: ${d}`,
    examOn: (d) => `Имтиҳон: ${d}`,
    correctMark: "тўғри",
    unknownAnswer: "Тўғри жавоб кўрсатилмаган",
    adminNote: "Админ изоҳи",
    statuses: { sent: "Юборилди", reviewing: "Кўриб чиқилмоқда", added: "Қўшилди", rejected: "Рад этилди" },
    errors: {
      text: "Савол матнини тўлиқ ёзинг",
      options: "2 тадан 6 тагача вариант киритинг, бўш қолдирманг",
      optionsDuplicate: "Вариантлар такрорланмасин",
      correct: "Тўғри жавобни танланг ёки \"билмайман\"ни белгиланг",
      date: "Имтиҳон санасини киритинг",
      future: "Имтиҳон санаси келажакда бўлиши мумкин эмас",
      limit: "Бугунги лимит тугади: бир кунда 10 тагача савол юбориш мумкин",
      generic: "Юборилмади. Бироздан кейин қайта уриниб кўринг",
      notRegistered: "Савол юбориш учун рўйхатдан ўтинг",
    },
  },
  referral: {
    title: "Дўстларни таклиф қилиш",
    desc: "Шахсий ҳаволангизни дўстларингизга юборинг. Ҳавола орқали рўйхатдан ўтганлар шу ерда кўринади.",
    link: "Сизнинг ҳаволангиз",
    copy: "Нусхалаш",
    copied: "Ҳавола нусхаланди",
    copyFailed: "Нусхалаб бўлмади — ҳаволани қўлда белгиланг",
    joined: "Қўшилганлар",
    paid: "Тўлов қилганлар",
    list: "Таклиф қилинганлар",
    empty: "Ҳаволангиз орқали ҳали ҳеч ким рўйхатдан ўтмаган",
    statusPaid: "Тўлов қилган",
    statusJoined: "Рўйхатдан ўтган",
    noBonus: "Ҳозирча таклиф учун бонус ёки пул берилмайди.",
    loadError: "Маълумот юкланмади. Саҳифани янгиланг",
  },
  battle: {
    title: "Билимлар жанги",
    desc: "Энг кўп имтиҳон якунлаган ўқувчилар рейтинги.",
    top10: "Топ 10",
    top100: "Топ 100",
    rank: "Ўрин",
    participant: "Иштирокчи",
    tests: "Тестлар",
    correct: "Тўғри",
    time: "Вақт",
    online: "Онлайн",
    offline: "Офлайн",
    you: "Сиз",
    yourPlace: "Сизнинг ўрнингиз",
    notRanked: "Сиз ҳали рейтингда йўқсиз: билет, мавзу тести, рандом тест ёки имтиҳонни саволларнинг камида ярмига жавоб бериб якунланг.",
    hidden: "Ўрнингизни фақат ўзингиз кўрасиз — рейтингда исмингиз чиқмайди.",
    join: "Рейтингда қатнашиш",
    joinDesc: "Қатнашсангиз, исмингиз ва фамилиянгизнинг бош ҳарфи ҳаммага кўринади. Исталган пайт профилда ўчириш мумкин.",
    joined: "Энди рейтингда кўринасиз. Рўйхат 2 дақиқада янгиланади",
    joinFailed: "Сақланмади. Қайта уриниб кўринг",
    registerNote: "Исмингиз ва фамилиянгизнинг бош ҳарфи \"Билимлар жанги\" рейтингида кўринади. Буни профилда ўчириш мумкин.",
    empty: "Рейтинг ҳали бўш",
    rules: "Тартиб: якунланган тестлар сони (билетлар, мавзу тестлари, рандом тестлар ва имтиҳонлар), тенг бўлса — тўғри жавоблар, кейин камроқ вақт. Битта билет ёки мавзу тести кунига бир марта ҳисобланади. Саволларнинг ярмидан камига жавоб берилган ёки жуда тез ечилган уриниш ҳисобланмайди.",
    updated: "Рўйхат ҳар 2 дақиқада янгиланади",
    loadError: "Рейтинг юкланмади. Бироздан кейин қайта уриниб кўринг",
    duration: cyrlDuration,
  },
  avatar: {
    title: "Аватар",
    desc: "JPG, PNG ёки WebP, 5 МБ гача. Расм 256×256 ўлчамга келтирилади, жойлашув ва бошқа маълумотлар ўчирилади.",
    upload: "Расм юклаш",
    replace: "Алмаштириш",
    remove: "Ўчириш",
    uploading: "Юкланмоқда…",
    uploaded: "Аватар сақланди",
    removed: "Аватар ўчирилди",
    errors: { type: "Фақат JPG, PNG ёки WebP расм", size: "Расм 5 МБ дан ошмасин", image: "Расм ўқилмади — бошқа файл танланг", generic: "Сақланмади. Қайта уриниб кўринг" },
    hideTitle: "Рейтингда кўринмаслик",
    hideDesc: "Ёқилса, \"Билимлар жанги\" рўйхатида исмингиз чиқмайди.",
    hideSaved: (h) => (h ? "Энди рейтингда кўринмайсиз" : "Энди рейтингда кўринасиз"),
  },
};

export const communityRu: CommunityTexts = {
  nav: { group: "Сообщество", examQuestions: "Вопрос с экзамена", referral: "Пригласить друзей", battle: "Битва знаний" },
  reports: {
    title: "Вопрос с экзамена",
    desc: "Отправьте вопрос, который попался на экзамене, но которого нет на сайте. Администратор проверит и добавит его в базу.",
    tabSend: "Отправить вопрос",
    tabMine: "Мои отправленные вопросы",
    language: "Язык вопроса",
    languages: LANGS,
    category: "Категория",
    examDate: "Дата экзамена",
    text: "Текст вопроса",
    textPlaceholder: "Напишите вопрос так, как он был на экзамене",
    noImage: "Изображение не отправляется — опишите ситуацию на рисунке словами.",
    options: "Варианты ответа",
    option: (n) => `Вариант ${n}`,
    addOption: "Добавить вариант",
    removeOption: (n) => `Удалить вариант ${n}`,
    correct: "Правильный ответ",
    dontKnow: "Не знаю правильный ответ",
    comment: "Комментарий (необязательно)",
    submit: "Отправить",
    sending: "Отправка…",
    sent: "Вопрос отправлен. Спасибо!",
    today: (n, limit) => `Отправлено сегодня: ${n}/${limit}`,
    empty: "Вы ещё не отправляли вопросы",
    emptyCta: "Отправить вопрос",
    sentAt: (d) => `Отправлен: ${d}`,
    examOn: (d) => `Экзамен: ${d}`,
    correctMark: "верно",
    unknownAnswer: "Правильный ответ не указан",
    adminNote: "Комментарий администратора",
    statuses: { sent: "Отправлен", reviewing: "На рассмотрении", added: "Добавлен", rejected: "Отклонён" },
    errors: {
      text: "Напишите текст вопроса полностью",
      options: "Введите от 2 до 6 вариантов, без пустых",
      optionsDuplicate: "Варианты не должны повторяться",
      correct: "Выберите правильный ответ или отметьте «не знаю»",
      date: "Укажите дату экзамена",
      future: "Дата экзамена не может быть в будущем",
      limit: "Лимит на сегодня исчерпан: не более 10 вопросов в день",
      generic: "Не отправлено. Попробуйте чуть позже",
      notRegistered: "Чтобы отправить вопрос, зарегистрируйтесь",
    },
  },
  referral: {
    title: "Пригласить друзей",
    desc: "Отправьте друзьям свою личную ссылку. Те, кто зарегистрируется по ней, появятся здесь.",
    link: "Ваша ссылка",
    copy: "Копировать",
    copied: "Ссылка скопирована",
    copyFailed: "Не удалось скопировать — выделите ссылку вручную",
    joined: "Присоединились",
    paid: "Оплатили",
    list: "Приглашённые",
    empty: "По вашей ссылке ещё никто не зарегистрировался",
    statusPaid: "Оплатил",
    statusJoined: "Зарегистрировался",
    noBonus: "Пока бонусы или деньги за приглашения не начисляются.",
    loadError: "Данные не загрузились. Обновите страницу",
  },
  battle: {
    title: "Битва знаний",
    desc: "Рейтинг учеников, завершивших больше всего экзаменов.",
    top10: "Топ 10",
    top100: "Топ 100",
    rank: "Место",
    participant: "Участник",
    tests: "Тесты",
    correct: "Верно",
    time: "Время",
    online: "Онлайн",
    offline: "Офлайн",
    you: "Вы",
    yourPlace: "Ваше место",
    notRanked: "Вас пока нет в рейтинге: завершите билет, тест по теме, случайный тест или экзамен, ответив хотя бы на половину вопросов.",
    hidden: "Своё место видите только вы — в рейтинге ваше имя не показывается.",
    join: "Участвовать в рейтинге",
    joinDesc: "При участии ваше имя и первая буква фамилии видны всем. Отключить можно в любой момент в профиле.",
    joined: "Теперь вы видны в рейтинге. Список обновится в течение 2 минут",
    joinFailed: "Не сохранено. Попробуйте ещё раз",
    registerNote: "Ваше имя и первая буква фамилии видны в рейтинге «Битва знаний». Это можно отключить в профиле.",
    empty: "Рейтинг пока пуст",
    rules: "Порядок: число завершённых тестов (билеты, тесты по темам, случайные тесты и экзамены), при равенстве — правильные ответы, затем меньшее время. Один билет или тест по теме засчитывается не чаще раза в день. Попытки, где отвечено меньше половины вопросов или решённые слишком быстро, не учитываются.",
    updated: "Список обновляется каждые 2 минуты",
    loadError: "Рейтинг не загрузился. Попробуйте чуть позже",
    duration: ruDuration,
  },
  avatar: {
    title: "Аватар",
    desc: "JPG, PNG или WebP, до 5 МБ. Изображение приводится к 256×256, геоданные и прочие метаданные удаляются.",
    upload: "Загрузить фото",
    replace: "Заменить",
    remove: "Удалить",
    uploading: "Загрузка…",
    uploaded: "Аватар сохранён",
    removed: "Аватар удалён",
    errors: { type: "Только JPG, PNG или WebP", size: "Размер не более 5 МБ", image: "Не удалось прочитать изображение — выберите другой файл", generic: "Не сохранено. Попробуйте ещё раз" },
    hideTitle: "Не показывать в рейтинге",
    hideDesc: "Если включено, ваше имя не появится в списке «Битва знаний».",
    hideSaved: (h) => (h ? "Теперь вы скрыты из рейтинга" : "Теперь вы видны в рейтинге"),
  },
};
