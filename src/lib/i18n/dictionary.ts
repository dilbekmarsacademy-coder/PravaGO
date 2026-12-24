import type { TgLinkTexts } from "./locales/tg-link";
import type { CommunityTexts } from "./locales/community";
import type { ReferenceTexts } from "./locales/reference";
import type { ContentCounts } from "@/lib/content-stats";
import type { ExamStatus } from "@/components/home/types";

export type Locale = "uz-latn" | "uz-cyrl" | "ru";

export const LOCALE_META: { value: Locale; label: string; nativeName: string }[] = [
  { value: "uz-latn", label: "UZ", nativeName: "Oʻzbekcha" },
  { value: "uz-cyrl", label: "ЎЗ", nativeName: "Ўзбекча" },
  { value: "ru", label: "RU", nativeName: "Русский" },
];

export const DEFAULT_LOCALE: Locale = "uz-latn";

export interface Dictionary {
  /** v2 5-bosqich: imtihonda tushgan savollar, referal, Bilimlar jangi, avatar. */
  community: CommunityTexts;
  reference: ReferenceTexts;
  /** Telegram bot havolasi bilan parol o'rnatish sahifasi. */
  tgLink: TgLinkTexts;

  meta: { title: string; description: string };

  header: {
    brand: string;
    /** Telefon menyusida yorug'/qorong'i rejim tugmasi yonidagi yozuv. */
    theme: string;
    nav: {
      boshSahifa: string;
      dastur: string;
      qandayIshlaydi: string;
      afzalliklar: string;
      narxlar: string;
      bizHaqimizda: string;
    };
    kirish: string;
    tezOrada: string;
    royxatdanOtish: string;
    menyuniOchish: string;
    menyuniYopish: string;
  };

  hero: {
    badge: string;
    /** Telefonda (tor ekran) — bir qatorga sig'adigan qisqa yorliq. */
    badgeShort: string;
    titlePre: string;
    titleHighlight: string;
    titlePost: string;
    /** Sonlar — haqiqiy chiqarilgan biletlar/savollar; null — sonsiz matn. */
    subtitle: (counts: ContentCounts | null) => string;
    ctaPrimary: string;
    ctaSecondary: string;
    note: string;
  };

  trustStats: {
    /** Haqiqiy sonlar bilan (son olinmasa bu ikki karta ko'rsatilmaydi). */
    tickets: { unit: string; desc: string };
    questions: { unit: string; desc: string };
    /** Songa bog'liq bo'lmagan kartalar. */
    items: { value: string; unit: string; desc: string }[];
  };

  examStatusOptions: { value: ExamStatus; title: string; desc: string }[];

  categorySection: {
    heading: string;
    cta: string;
  };

  howItWorks: {
    eyebrow: string;
    heading: string;
    steps: { title: string; desc: string }[];
  };

  productPreview: {
    eyebrow: string;
    heading: string;
    desc: string;
    checklist: (counts: ContentCounts | null) => string[];
    cta: string;
    shaxsiyKabinet: string;
    online: string;
    kun: string;
    bugungiVazifa: string;
    vazifaTitle: string;
    vazifaDesc: string;
    bilet: string;
    oxirgiNatija: string;
    /** Maketdagi raqam namuna ekanini bildiruvchi belgi. */
    namuna: string;
  };

  pricing: {
    eyebrow: string;
    heading: string;
    desc: string;
    somLabel: string;
    ommabop: string;
    tanlash: string;
    /** Muddat almashtirgich: 7 → "1 hafta", 30 → "1 oy". */
    durationLabel: (days: number) => string;
    /** "14 kun uchun" */
    period: (days: number) => string;
    /** Premium/Mentor muddati: "Imtihondan o'tguncha". */
    untilPassed: string;
    /** /tariflar havolasi */
    details: string;
    /** Narx va muddat — src/config/tariffs.ts; tartib TARIFFS bilan bir xil. */
    plans: {
      name: string;
      desc: string;
      /** "Standartdagi hamma narsa +" yoki null. */
      inherits: string | null;
      features: string[];
    }[];
  };

  finalCta: {
    heading: string;
    desc: (counts: ContentCounts | null) => string;
    cta: string;
  };

  /** "Kursga yozilish" — Telegram'dagi akademiya akkauntiga (BUSINESS.telegram). */
  enroll: {
    label: string;
    /** Ekran o'quvchilar uchun: havola yangi oynada ochiladi. */
    aria: string;
  };

  /** Eski manzildagi "Sayt ko'chdi" sahifasi. */
  moved: {
    eyebrow: string;
    /** Domen (pravaishonch.uz) alohida qatorda ko'rsatiladi. */
    titlePre: string;
    body: string;
    button: string;
    countdown: (seconds: number) => string;
    signedIn: string;
  };
  /** Yangi manzildagi avtomatik kirish (/auth/transfer). */
  transfer: {
    loading: string;
    failed: string;
  };

  footer: {
    tagline: string;
    copyright: string;
    /** "Biz haqimizda": brend nomi ikkala shaklda (PravaIshonch / Prava Ishonch). */
    about: string;
    /** Ommaviy sahifalar (/tariflar, /oferta, /qaytarish, /maxfiylik, /aloqa). */
    links: { tariffs: string; offer: string; refund: string; privacy: string; contact: string };
    contactsTitle: string;
    legalTitle: string;
    workingHours: string;
    stir: string;
  };

  registerModal: {
    qadam: (current: number, total: number) => string;
    yopish: string;
    offer: {
      title: string;
      intro: string;
      rules: string[];
      /** Rozilik: "{pre}<oferta>{mid}<maxfiylik siyosati>{post}" — havolalar /oferta va /maxfiylik. */
      consent: { pre: string; offer: string; mid: string; privacy: string; post: string };
      cta: string;
    };
    status: {
      title: string;
      ariaLabel: string;
      cta: string;
    };
    form: {
      title: string;
      firstName: string;
      firstNamePlaceholder: string;
      lastName: string;
      lastNamePlaceholder: string;
      age: string;
      agePlaceholder: string;
      phone: string;
      phonePlaceholder: string;
      cta: string;
      errors: {
        firstNameRequired: string;
        firstNameInvalid: string;
        lastNameRequired: string;
        lastNameInvalid: string;
        ageInvalid: string;
        ageRange: string;
        phoneIncomplete: string;
        phoneTaken: string;
        rateLimited: string;
        serverError: string;
      };
    };
    otp: {
      title: string;
      subtitle: (phone: string) => string;
      label: string;
      placeholder: string;
      cta: string;
      errorInvalid: string;
    };
  };

  theme: { toLight: string; toDark: string };

  kabinet: {
    header: {
      active: string;
      logout: string;
      language: string;
      menu: string;
      category: Record<ExamStatus, string>;
    };
    loadError: { title: string; desc: string; retry: string };
    ready: { title: string; desc: string };
    continueCard: {
      eyebrow: string;
      location: (day: number, order: number) => string;
      stages: { video: string; pdf: string; test: string };
      retryTest: (percent: number) => string;
      cta: string;
    };
    overall: {
      eyebrow: string;
      ariaLabel: string;
      completedTopics: string;
      completedDays: string;
    };
    curriculum: {
      eyebrow: string;
      dayTitle: (day: number) => string;
      dayQuestions: (count: number) => string;
      dayProgressAria: (day: number) => string;
      status: { completed: string; current: string; locked: string; firstTopicOpen: string };
    };
    topic: {
      testNo: (testNo: number) => string;
      questions: (count: number) => string;
      notStarted: string;
      order: (order: number) => string;
      comingSoon: string;
      videoWatched: string;
      videoPercent: (percent: number) => string;
      videoSoon: string;
      lockedHint: (percent: number) => string;
    };
    finalExam: {
      badge: string;
      title: string;
      pool: (count: number) => string;
      format: (questions: number, minutes: number) => string;
      attempts: (used: number, max: number) => string;
      open: string;
      locked: string;
      lockedHint: string;
    };
    newTests: {
      title: string;
      desc: string;
      questions: (n: number) => string;
      best: (percent: number) => string;
      notStarted: string;
      empty: string;
      tests: (n: number) => string;
      passedOf: (passed: number, total: number) => string;
      back: string;
      groupEmpty: string;
    };
    insight: {
      title: string;
      desc: string;
      noAttempts: string;
      generate: string;
      refresh: string;
      nextAt: (time: string) => string;
      upToDate: string;
      topicsPassed: (passed: number, total: number) => string;
      average: string;
      recent: string;
      accuracy: string;
      weak: string;
      strong: string;
      mostWrong: (n: number) => string;
      tips: string;
      updated: (date: string) => string;
      aiOff: string;
      error: string;
      privacy: string;
    };
    randomTest: {
      title: string;
      questionsUnit: string;
      note: string;
      minutes: (n: number) => string;
      pageTitle: (size: number) => string;
      pageTitleNoSize: string;
      intro: string;
      start: string;
      starting: string;
      cancel: string;
      confirmTitle: (size: number) => string;
      confirmDesc: (size: number) => string;
      notEnoughTitle: string;
      notEnoughDesc: (available: number, size: number) => string;
      startWithAvailable: (n: number) => string;
      noQuestions: string;
      activeTitle: string;
      activeDesc: (answered: number, total: number) => string;
      activeBlocks: string;
      continue: string;
      finishActive: string;
      historyTitle: string;
      historyEmpty: string;
      status: { finished: string; expired: string; in_progress: string };
      open: string;
      loadError: string;
      retry: string;
      sessionTitle: (total: number) => string;
      timeUp: string;
      reviewTitle: string;
      filterAll: string;
      filterWrong: string;
      filterUnanswered: string;
      filterEmpty: string;
      showMore: string;
      newTest: string;
      notAnswered: string;
      answerTimeUp: string;
    };
    device: {
      detecting: string;
      tablet: string;
      mobile: string;
      desktop: string;
      current: string;
      singleDevice: string;
    };
    topicPage: { soon: string; dayTopic: (day: number, order: number) => string };
    backToKabinet: string;
  };

  testSession: {
    loading: string;
    loadError: string;
    checkError: string;
    solved: (current: number, total: number) => string;
    questionOf: (index: number, total: number) => string;
    questionNumber: (index: number) => string;
    imageOnlyQuestion: string;
    finishTest: string;
    finishShort: string;
    continueTest: string;
    finishModalTitle: string;
    finishModalUnanswered: (unanswered: number) => string;
    finishModalAllAnswered: string;
    finishModalRemaining: string;
    finishModalResult: string;
    finishModalResultValue: (correct: number, total: number, percent: number) => string;
    finishConfirm: string;
    /** Javobni tasdiqlash paneli (tasodifan bosib yuborishdan himoya). */
    /** Javobni tasdiqlash oynasi: sarlavha, savol (variant belgisi va to'liq matni alohida ko'rsatiladi). */
    confirmAnswerTitle: string;
    confirmAnswerQuestion: string;
    confirmAnswerYes: string;
    confirmAnswerNo: string;
    nextTopic: string;
    nextDay: string;
    completeTitle: string;
    dayCompleteTitle: (day: number) => string;
    completeResult: (correct: number, total: number, percent: number) => string;
    notPassedTitle: string;
    notPassedDesc: (passPercent: number) => string;
    viewResults: string;
    timeLeft: string;
    timeRunningOut: string;
    timeUp: string;
    redirecting: (seconds: number) => string;
    goToKabinet: string;
    kbdAnswer: string;
    kbdOr: string;
    kbdQuestions: string;
    resultTitle: string;
    resultScore: (correct: number, total: number, percent: number) => string;
    passed: string;
    failed: string;
    passRule: (percent: number) => string;
    examPassRule: (needed: number, total: number) => string;
    correctLabel: string;
    wrongLabel: string;
    unansweredLabel: string;
    timeSpent: string;
    wrongListTitle: string;
    noWrong: string;
    yourAnswer: string;
    correctAnswer: string;
    retryWrong: string;
    restart: string;
    keyword: string;
    showHint: string;
    hideHint: string;
    videoLesson: string;
    bookmark: string;
    unbookmark: string;
    zoomImage: string;
    imageFailed: string;
    imageRetry: string;
    closeImage: string;
    /** Kattalashgan rasmga yana bosish — asl holatiga qaytaradi. */
    shrinkImage: string;
    moreActions: string;
    openNavigator: string;
    navigatorTitle: string;
    close: string;
    prev: string;
    next: string;
    imageAlt: string;
    questionAria: (index: number, state: "correct" | "incorrect" | "answered" | null, bookmarked: boolean) => string;
    kbdSave: string;
  };

  /** Video dars: player va testni qulflash ekrani. Matnlarda video manbai tilga olinmaydi. */
  lesson: {
    videoLabel: string;
    player: {
      play: string;
      pause: string;
      mute: string;
      unmute: string;
      volume: string;
      speed: string;
      fullscreen: string;
      exitFullscreen: string;
      timeline: string;
      seekLocked: string;
      /** Tugallangan mavzu: to'liq boshqaruv (surish, oldinga/orqaga). */
      reviewMode: string;
      loading: string;
      errorTitle: string;
      errorDesc: string;
      retry: string;
      start: string;
      resume: (time: string) => string;
      tapAgain: string;
      paused: string;
      replay: string;
      watched: string;
      keyboardHint: string;
      /** Tugallangan mavzuda (erkin surish). */
      keyboardHintReview: string;
      /** Skrinshot/ekran yozish urinishida video ustidagi qalqon matni. */
      protected: string;
      /** VAQTINCHA: sinov uchun oldinga o'tkazish tugmalari (NEXT_PUBLIC_LESSON_SKIP). */
      skipForward: string;
      skipToEnd: string;
      /** "10 soniya orqaga" tugmasi. */
      seekBack: string;
      /** Tugash ekrani sarlavhasi. */
      ended: string;
      /** Qalqondan (fokus yo'qotish, skrinshot) keyin ijroni qaytarish. */
      continue: string;
      /** Oyna fokusni yo'qotganda qalqon matni. */
      away: string;
      /** Dasturchi vositalari ochilganda (pauza qilinadi). */
      devtools: string;
      /** Darsga hali video ulanmagan. */
      notReadyTitle: string;
      notReadyDesc: string;
    };
    gate: {
      lockedTitle: string;
      progress: (percent: number) => string;
      unlocked: string;
      /** Video ko'rildi, test esa savollar bilan tanishilgach ochiladi. */
      videoDone: string;
      keywordsTitle: string;
      keywordsProgress: (done: number, total: number) => string;
      keywordsButton: string;
      testLockedHint: string;
      testUnlocked: string;
      startTest: string;
      checking: string;
      /** Test sahifasi hali ulanmagan — modal. */
      soonTitle: string;
      soonDesc: string;
      close: string;
      /** Yangi oqim (video → kalit so'zlar → test) — topicFlowGatingEnabled. */
      flow: {
        steps: { video: string; keywords: string; test: string };
        done: string;
        videoTitle: string;
        keywordsTitle: string;
        readyTitle: string;
        lockedHint: string;
        keywordsButton: string;
      };
    };
  };

  saved: {
    /** Nomi aniqlanmagan mavzu (ichki kod o'rniga). */
    otherTopic: string;
    title: string;
    total: (count: number) => string;
    /** Kabinet header'idagi ikonka uchun. */
    headerAria: (count: number) => string;
    toast: {
      saved: string;
      removed: string;
      view: string;
      undo: string;
      error: string;
      limit: (limit: number) => string;
      dismiss: string;
    };
    card: {
      eyebrow: string;
      desc: (count: number) => string;
      empty: string;
      viewAll: string;
    };
    page: {
      searchLabel: string;
      searchPlaceholder: string;
      topicLabel: string;
      allTopics: string;
      sortLabel: string;
      sortNew: string;
      sortOld: string;
      modeLabel: string;
      modeView: string;
      modeReview: string;
      filtersTitle: string;
      practice: string;
      practiceTopic: string;
      practiceTitle: string;
      loadMore: string;
      loading: string;
      emptyTitle: string;
      emptyDesc: string;
      emptyCta: string;
      noResultsTitle: string;
      noResultsDesc: string;
      clearFilters: string;
      errorTitle: string;
      errorDesc: string;
      retry: string;
    };
    item: {
      /** Kun, kun ichidagi mavzu tartibi va savol tartibi. */
      location: (day: number, topicOrder: number, questionOrder: number) => string;
      questionNo: (order: number) => string;
      correctAnswer: string;
      keyword: string;
      locked: string;
      reviewHint: string;
      reviewCorrect: string;
      reviewWrong: string;
      reviewAgain: string;
      noteLabel: string;
      addNote: string;
      editNote: string;
      notePlaceholder: string;
      noteSaving: string;
      noteSaved: string;
      noteError: string;
      remove: string;
      video: string;
      sourceExam: string;
    };
    ago: {
      justNow: string;
      minutes: (n: number) => string;
      hours: (n: number) => string;
      days: (n: number) => string;
      months: (n: number) => string;
      years: (n: number) => string;
    };
  };

  /** Kalit so'zlar: test natijasi, "Saqlanganlar" va mavzudagi "Kalit so'zlar" bo'limi. */
  keywords: {
    /** Savolda kalit so'z umuman yo'q. */
    none: string;
    /** Chipning bitta qismi (savol yoki javob kaliti) yo'q. */
    partNone: string;
    questionKey: string;
    answerKey: string;
    open: string;
    openDesc: string;
    page: {
      eyebrow: string;
      title: string;
      progress: (done: number, total: number) => string;
      progressAria: string;
      searchLabel: string;
      searchPlaceholder: string;
      hideAnswers: string;
      tapToReveal: string;
      questionNo: (order: number) => string;
      correctAnswer: string;
      explanation: string;
      reviewed: string;
      markReviewed: (order: number) => string;
      /** Sahifa boshidagi tushuntirish: hammasi bilan tanishilgach test ochiladi. */
      intro: string;
      startLocked: (left: number) => string;
      allReviewed: string;
      /** Yangi oqim: "Tanishib chiqdim" (sahifa oxirigacha ko'rilgach yoqiladi). */
      flow: {
        button: string;
        saving: string;
        scrollHint: string;
        searchHint: string;
        done: string;
        error: string;
        lockedHint: string;
        /** Oxiriga yetildi — tugmani bosish kerak. */
        pressHint: string;
      };
      reviewError: string;
      noResultsTitle: string;
      noResultsDesc: string;
      clearSearch: string;
      emptyTitle: string;
      emptyDesc: string;
      /** Mavzudagi birorta savolda kalit so'z yo'q. */
      topicNone: string;
      lockedTitle: string;
      lockedDesc: string;
      goToVideo: string;
      loadError: string;
      retry: string;
      startTest: string;
      backToTopic: string;
    };
  };

  /** Telefon + parol bilan kirish oynasi (v2): kirish, ro'yxatdan o'tish, parolni tiklash. */
  /** v2 kabinet: qobiq (menyu), bosh ekran, biletlar, trenirovka, obuna, profil. */
  kv2: {
    nav: {
      home: string; course: string; training: string; random: string; tickets: string; saved: string;
      finalExam: string; certificates: string; subscription: string; profile: string;
      mySubscription: string; help: string; mockExam: string; results: string; mistakes: string; groupExam: string;
      groupLearn: string; groupAccount: string;
      menu: string; closeMenu: string; soon: string;
      upcoming: { exam: string; results: string; mistakes: string; rules: string; examQuestions: string; referral: string; battle: string };
    };
    mockExam: {
      title: string; desc: string;
      rulesTitle: string;
      rules: (s: { questions: number; minutes: number; passCorrect: number }) => string[];
      freeLeft: (n: number) => string; unlimited: string; freeUsed: string;
      start: string; starting: string; resume: string; activeNote: (time: string) => string;
      confirmTitle: string; confirmDesc: string; confirmStart: string; cancel: string;
      notEnough: (n: number, need: number) => string; error: string; retry: string;
      timeLeft: string; question: (n: number, total: number) => string; questionNo: (n: number) => string; answeredOf: (a: number, total: number) => string;
      prev: string; next: string; finish: string; finishing: string;
      finishTitle: string; finishUnanswered: (n: number) => string; finishAll: string; finishConfirm: string; backToExam: string;
      blurred: string; saveError: string; timeUp: string; leaveTitle: string; leaveDesc: string; leaveConfirm: string;
      resultTitle: string; passed: string; failed: string;
      stats: { correct: string; wrong: string; unanswered: string; time: string };
      needCorrect: (pass: number, total: number) => string;
      review: string; yourAnswer: string; correctAnswer: string; noAnswer: string; explanation: string; explanationLocked: string; source: string;
      toResults: string; toMistakes: string; again: string;
    };
    results: {
      title: string; desc: string; empty: string; emptyDesc: string; startExam: string;
      attempts: string; average: string; best: string; passedCount: string;
      date: string; status: string; open: string; expired: string; inProgress: string;
    };
    mistakes: {
      title: string; desc: string; noExam: string; noExamDesc: string; none: string; noneDesc: string; takeExam: string;
      count: (n: number) => string; examOn: (date: string) => string;
    };
    help: { title: string; desc: string; descNoGroup: string; contact: string; contactDesc: string; contactCta: string };
    forcePassword: { title: string; desc: string; done: string };
    bottom: { language: string; theme: string; light: string; dark: string; logout: string };
    tier: { none: string; standart: string; premium: string; mentor: string; center: string };
    home: {
      hello: (name: string) => string;
      subtitle: string;
      qaGroup: string; qaGroupDesc: string;
      buy: string; buyDesc: string;
      help: string; helpDesc: string; helpDescNoGroup: string;
      apps: string; appsDesc: string; notLaunched: string;
      counters: { saved: string; mistakes: string; total: string };
      testSection: string;
      training: string; trainingDesc: string;
      random: string; randomDesc: string;
      tickets: string; ticketsDesc: string;
      saved: string; savedDesc: string;
      locked: string;
      course: string; courseDesc: string; courseOpen: string;
    };
    gate: { title: string; desc: string; premiumTitle: string; premiumDesc: string; examTitle: string; examDesc: string; toTariffs: string; close: string };
    tickets: { title: string; desc: string; empty: string; questions: (n: number) => string; passed: string; best: (p: number) => string; open: string; loadError: string; retry: string };
    training: { title: string; desc: string; day: (n: number) => string; needsVideo: string; toLesson: string; start: string; empty: string; videoFree: string };
    subscription: {
      title: string; desc: string; tariffs: string; current: string; expires: (date: string) => string; unlimited: string;
      history: string; historyEmpty: string; historyError: string;
      cols: { date: string; method: string; amount: string; status: string };
      methods: { payme: string; click: string; manual: string };
      statuses: { paid: string; pending: string; cancelled: string };
      sum: (amount: string) => string;
      support: string; supportDesc: string; supportCta: string;
      qa: string; qaDesc: string; qaCta: string;
    };
    profile: {
      title: string; desc: string; readOnly: string;
      firstName: string; lastName: string; phone: string; examStatus: string; subscription: string; expires: string;
      unlimited: string; none: string;
      statuses: { active: string; expired: string; none: string; center: string };
      sessions: string; sessionsDesc: string; thisDevice: string; lastSeen: (date: string) => string; unknownDevice: string; signedIn: (date: string) => string; activeFor: (duration: string) => string; duration: (minutes: number) => string; justNow: string; revoke: string; revoked: string; revokeError: string;
      password: string; passwordDesc: string; current: string; next: string; confirm: string; save: string; saving: string;
      changed: (n: number) => string; noPassword: string;
      errors: { currentInvalid: string; mismatch: string; weak: string; same: string; rateLimited: string; generic: string; required: string };
      loadError: string;
    };
  };

  auth: {
    login: string;
    start: string;
    toKabinet: string;
    close: string;
    phone: string;
    password: string;
    passwordConfirm: string;
    showPassword: string;
    hidePassword: string;
    loginTitle: string;
    loginDesc: string;
    loginSubmit: string;
    loginSubmitting: string;
    forgot: string;
    noAccount: string;
    toRegister: string;
    registerTitle: string;
    registerDesc: string;
    firstName: string;
    firstNamePlaceholder: string;
    lastName: string;
    lastNamePlaceholder: string;
    examStatus: string;
    consentPre: string;
    consentOffer: string;
    consentMid: string;
    consentPrivacy: string;
    consentPost: string;
    rulesTitle: string;
    ruleLength: string;
    ruleUpper: string;
    ruleLower: string;
    ruleDigit: string;
    ruleMet: string;
    ruleUnmet: string;
    confirmMatch: string;
    confirmMismatch: string;
    secretWarning: string;
    registerSubmit: string;
    registerSubmitting: string;
    haveAccount: string;
    toLogin: string;
    botRegister: string;
    forgotTitle: string;
    forgotDesc: string;
    /** Bot o'chiq bo'lsa — faqat admin. */
    forgotDescAdminOnly: string;
    forgotBotDesc: string;
    contactAdmin: string;
    telegramReset: string;
    backToLogin: string;
    opensInNewTab: string;
    phoneTakenMessage: string;
    phoneTakenAction: string;
    kickedReplaced: string;
    kickedRevoked: string;
    kickedInactive: string;
    errPhoneIncomplete: string;
    errPasswordRequired: string;
    /** Bo'sh maydon. */
    errFirstNameEmpty: string;
    errLastNameEmpty: string;
    /** Noto'g'ri belgi yozilganda. */
    errFirstName: string;
    errLastName: string;
    errPasswordWeak: string;
    errPasswordMismatch: string;
    errExamStatus: string;
    errConsent: string;
    errInvalidCredentials: string;
    errRateLimited: string;
    errRegisterRateLimited: string;
    errInactive: string;
    errNetwork: string;
    errServer: string;
  };

  /** "Men shu yerda o'qiyman" — o'quv markaz o'quvchisi kirishi. */
  centerLogin: {
    button: string;
    buttonHint: string;
    title: string;
    desc: string;
    phone: string;
    phonePlaceholder: string;
    login: string;
    loginPlaceholder: string;
    password: string;
    showPassword: string;
    hidePassword: string;
    oneDeviceNote: string;
    submit: string;
    submitting: string;
    errors: {
      phoneIncomplete: string;
      required: string;
      invalid: string;
      rateLimited: string;
      inactive: string;
      network: string;
      server: string;
    };
    kicked: {
      replaced: string;
      revoked: string;
      inactive: string;
    };
    accessDisabled: { title: string; desc: string };
  };
  /** Admin saytni foydalanuvchi uchun yopgan (403 SITE_CLOSED) — butun ekranli sahifa. */
  siteClosed: {
    title: string;
    desc: string;
    contact: string;
    recheck: string;
    stillClosed: string;
  };
  /** Butun sayt vaqtincha to'xtatilgan (texnik tanaffus, 503 SITE_MAINTENANCE). */
  maintenance: {
    title: string;
    desc: string;
    contact: string;
    recheck: string;
    stillClosed: string;
  };
  /** Onlayn to'lov (Payme): /tariflar tugmalari va /kabinet/tolov-natija. */
  onlinePay: {
    payme: string;
    click: string;
    buy: string;
    buySoon: string;
    soon: string;
    resultTitle: string;
    paid: { title: string; desc: string };
    pending: { title: string; desc: string };
    cancelled: { title: string; desc: string };
    notFound: { title: string; desc: string };
    offline: { title: string; desc: string };
    toKabinet: string;
    toTariffs: string;
    recheck: string;
    errors: { alreadyOpen: string; disabled: string; generic: string };
    /** Onlayn Standart: dars sahifasida video o'rniga. */
    noVideo: { title: string; desc: string; keywordsHint: string };
    /** /tolov sahifasi. */
    tolov: {
      title: string;
      pendingTitle: string;
      notice: string;
      allTariffs: string;
      manualTitle: string;
      manualDesc: (price: string) => string;
      noteLabel: string;
      notePlaceholder: string;
      send: string;
      sendError: string;
      requestAccepted: string;
      amount: string;
      pendingDesc: string;
      phoneTaken: string;
      noConnection: string;
      retry: string;
      secure: string;
      offerPre: string;
      offerLink: string;
      offerPost: string;
      questions: string;
    };
  };
}
