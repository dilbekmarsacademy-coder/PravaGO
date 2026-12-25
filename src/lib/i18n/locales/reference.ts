// "Qoidalar va belgilar" bo'limi interfeys matnlari (3 tilda). Huquqiy matnning o'zi —
// faqat lex.uz dan, backend orqali keladi (bu faylda emas).

export interface ReferenceTexts {
  nav: string;
  title: string;
  desc: string;
  /** Jarimalar bo'limi yashirin bo'lganda (REFERENCE_FINES_ENABLED o'chiq). */
  descNoFines: string;
  tabs: { rules: string; signs: string; fines: string };
  search: string;
  searchEmpty: string;
  results: (n: number) => string;
  source: string;
  edition: string;
  editionUnknown: string;
  langMissing: string;
  chapters: string;
  chapter: (n: string) => string;
  item: (n: string) => string;
  prev: string;
  next: string;
  back: string;
  signsSheets: string;
  signsSheetNote: string;
  noDesc: string;
  article: (n: string) => string;
  part: (n: number) => string;
  popular: string;
  popularNote: string;
  all: string;
  bhm: (value: string, since: string) => string;
  bhmSource: string;
  amountBhm: string;
  amountSum: string;
  forCitizens: string;
  forOfficials: string;
  noAmount: string;
  /** Jarimalar tepasidagi ogohlantirish. */
  disclaimer: string;
  error: string;
  retry: string;
}

export const referenceUzLatn: ReferenceTexts = {
  nav: "Qoidalar va belgilar",
  title: "Qoidalar va belgilar",
  desc: "Yo'l harakati qoidalari, yo'l belgilari va jarimalar — lex.uz dagi amaldagi rasmiy matn.",
  descNoFines: "Yo'l harakati qoidalari va yo'l belgilari — lex.uz dagi amaldagi rasmiy matn.",
  tabs: { rules: "Yo'l harakati qoidalari", signs: "Yo'l belgilari", fines: "Jarimalar" },
  search: "Qidirish",
  searchEmpty: "Hech narsa topilmadi",
  results: (n) => `${n} ta natija`,
  source: "Manba",
  edition: "Tahrir sanasi",
  editionUnknown: "ko'rsatilmagan",
  langMissing: "Bu til hali yo'q — rasmiy matn (o'zbek tilida) ko'rsatilmoqda.",
  chapters: "Boblar",
  chapter: (n) => `${n}-bob`,
  item: (n) => `${n}-band`,
  prev: "Oldingi bob",
  next: "Keyingi bob",
  back: "Boblar ro'yxati",
  signsSheets: "Rasmiy jadval (lex.uz)",
  signsSheetNote: "Belgilar rasmi lex.uz dagi rasmiy jadvaldan kesib olingan. Jadvalda rasmi bo'lmagan yoki matnga mos kelmagan belgilar rasmsiz ko'rsatiladi.",
  noDesc: "Rasmiy matnda alohida tavsif yo'q.",
  article: (n) => `${n}-modda`,
  part: (n) => `${n}-qism`,
  popular: "Ko'p uchraydiganlar",
  popularNote: "Tahririyat tanlovi — qonunda bunday ro'yxat yo'q.",
  all: "Barcha moddalar",
  bhm: (value, since) => `BHM — ${value} so'm (${since} dan)`,
  bhmSource: "BHM manbasi",
  amountBhm: "BHM",
  amountSum: "so'm",
  forCitizens: "Fuqarolarga",
  forOfficials: "Mansabdor shaxslarga",
  noAmount: "Jarima miqdori yo'q (boshqa jazo)",
  disclaimer: "Ma'lumot uchun, rasmiy matn lex.uz da.",
  error: "Yuklab bo'lmadi",
  retry: "Qayta urinish",
};

export const referenceUzCyrl: ReferenceTexts = {
  nav: "Қоидалар ва белгилар",
  title: "Қоидалар ва белгилар",
  desc: "Йўл ҳаракати қоидалари, йўл белгилари ва жарималар — lex.uz даги амалдаги расмий матн.",
  descNoFines: "Йўл ҳаракати қоидалари ва йўл белгилари — lex.uz даги амалдаги расмий матн.",
  tabs: { rules: "Йўл ҳаракати қоидалари", signs: "Йўл белгилари", fines: "Жарималар" },
  search: "Қидириш",
  searchEmpty: "Ҳеч нарса топилмади",
  results: (n) => `${n} та натижа`,
  source: "Манба",
  edition: "Таҳрир санаси",
  editionUnknown: "кўрсатилмаган",
  langMissing: "Бу тил ҳали йўқ — расмий матн (ўзбек тилида) кўрсатилмоқда.",
  chapters: "Боблар",
  chapter: (n) => `${n}-боб`,
  item: (n) => `${n}-банд`,
  prev: "Олдинги боб",
  next: "Кейинги боб",
  back: "Боблар рўйхати",
  signsSheets: "Расмий жадвал (lex.uz)",
  signsSheetNote: "Белгилар расми lex.uz даги расмий жадвалдан кесиб олинган. Жадвалда расми бўлмаган ёки матнга мос келмаган белгилар расмсиз кўрсатилади.",
  noDesc: "Расмий матнда алоҳида тавсиф йўқ.",
  article: (n) => `${n}-модда`,
  part: (n) => `${n}-қисм`,
  popular: "Кўп учрайдиганлар",
  popularNote: "Таҳририят танлови — қонунда бундай рўйхат йўқ.",
  all: "Барча моддалар",
  bhm: (value, since) => `БҲМ — ${value} сўм (${since} дан)`,
  bhmSource: "БҲМ манбаси",
  amountBhm: "БҲМ",
  amountSum: "сўм",
  forCitizens: "Фуқароларга",
  forOfficials: "Мансабдор шахсларга",
  noAmount: "Жарима миқдори йўқ (бошқа жазо)",
  disclaimer: "Маълумот учун, расмий матн lex.uz да.",
  error: "Юклаб бўлмади",
  retry: "Қайта уриниш",
};

export const referenceRu: ReferenceTexts = {
  nav: "Правила и знаки",
  title: "Правила и знаки",
  desc: "Правила дорожного движения, дорожные знаки и штрафы — действующий официальный текст с lex.uz.",
  descNoFines: "Правила дорожного движения и дорожные знаки — действующий официальный текст с lex.uz.",
  tabs: { rules: "Правила дорожного движения", signs: "Дорожные знаки", fines: "Штрафы" },
  search: "Поиск",
  searchEmpty: "Ничего не найдено",
  results: (n) => `Найдено: ${n}`,
  source: "Источник",
  edition: "Дата редакции",
  editionUnknown: "не указана",
  langMissing: "Этого языка пока нет — показан официальный текст (на узбекском).",
  chapters: "Главы",
  chapter: (n) => `Глава ${n}`,
  item: (n) => `Пункт ${n}`,
  prev: "Предыдущая глава",
  next: "Следующая глава",
  back: "Список глав",
  signsSheets: "Официальная таблица (lex.uz)",
  signsSheetNote: "Изображения знаков вырезаны из официальной таблицы на lex.uz. Знаки, которых нет в таблице или чьё изображение не соответствует тексту, показаны без картинки.",
  noDesc: "В официальном тексте нет отдельного описания.",
  article: (n) => `Статья ${n}`,
  part: (n) => `Часть ${n}`,
  popular: "Часто встречающиеся",
  popularNote: "Подборка редакции — в законе такого списка нет.",
  all: "Все статьи",
  bhm: (value, since) => `БРВ — ${value} сум (с ${since})`,
  bhmSource: "Источник БРВ",
  amountBhm: "БРВ",
  amountSum: "сум",
  forCitizens: "Гражданам",
  forOfficials: "Должностным лицам",
  noAmount: "Штраф не предусмотрен (иное наказание)",
  disclaimer: "Для информации, официальный текст — на lex.uz.",
  error: "Не удалось загрузить",
  retry: "Повторить",
};
