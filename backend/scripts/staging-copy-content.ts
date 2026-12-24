/**
 * Staging kontentini productiondan ko'chirish (v2, 3-bosqich).
 *
 * Faqat kontent: mavzular, chiqarilgan testlar/biletlar (to'plamlar va guruhlar),
 * savollar, variantlar, izohlar, kalit so'zlar, rasm havolalari (+ savollar
 * ishlatadigan ommaviy rasmlar /media/<id>) va videolar (LessonVideo).
 * Foydalanuvchi, seans, to'lov, natija, audit va AI import jadvallari RUXSAT
 * RO'YXATIDA YO'Q — skript ularni o'qimaydi ham.
 *
 * Himoyalar:
 *  - manba faqat READ ONLY tranzaksiyada o'qiladi (tekshiriladi: transaction_read_only = on);
 *  - maqsad bazaning nomi aynan "staging" bo'lmasa — to'xtaydi (URL'dagi nom va current_database());
 *  - maqsad manzili manba bilan bir xil bo'lsa (host:port/baza) — to'xtaydi;
 *  - standart rejim dry-run (faqat sonlar); yozish uchun --apply;
 *  - manzillar, parollar va xato matnidagi URL'lar hech qachon chiqarilmaydi.
 *
 * Ishga tushirish (backend/ ichida):
 *   STAGING_COPY_SOURCE_URL=... STAGING_COPY_TARGET_URL=... npx ts-node scripts/staging-copy-content.ts           # dry-run
 *   STAGING_COPY_SOURCE_URL=... STAGING_COPY_TARGET_URL=... npx ts-node scripts/staging-copy-content.ts --apply   # yozish
 *
 * Rasmlar (qaror 9): STAGING_COPY_IMAGE_BASE_URL berilsa (production backend manzili, masalan
 * https://<backend-host>), savollardagi nisbiy "/images/..." va "/media/..." havolalari shu manzilga
 * absolyut qilib yoziladi va rasm baytlari (MediaAsset) ko'chirilmaydi — staging production
 * rasmlarini faqat o'qiydi. Berilmasa — havolalar nisbiy qoladi va savollar ishlatadigan ommaviy
 * MediaAsset yozuvlari staging bazasiga ko'chiriladi.
 *
 * --apply maqsadda: mavzular/guruhlar to'liq almashtiriladi (staging'dagi eski mavzular
 * o'chiriladi — ularga bog'langan staging test natijalari ham kaskad bilan ketadi),
 * rasmlar va videolar id bo'yicha qo'shiladi/yangilanadi.
 */
import { Prisma, PrismaClient } from "@prisma/client";

export const TARGET_DB_NAME = "staging";
/** Biletlar guruhi nomi (v2 migratsiyasidagi `~* 'bilet' OR ~* 'билет'` bilan bir xil). */
export const TICKET_GROUP_NAME = /bilet|билет/i;

/** Ruxsat ro'yxati — faqat shu jadvallar o'qiladi va yoziladi. */
export const ALLOWED_TABLES = ["TestGroup", "Topic", "Question", "Option", "QuestionKeyword", "LessonVideo", "MediaAsset"] as const;

/** Hech qachon ko'chirilmaydi (hujjat va test uchun; ruxsat ro'yxati bilan kesishmasligi tekshiriladi). */
export const FORBIDDEN_TABLES = [
  "User", "Session", "SessionTransferCode", "UserLoginAttempt", "Admin", "AdminSession", "AdminLoginAttempt", "AuditLog",
  "Payment", "Order", "PaymeTransaction", "ClickTransaction", "Subscription",
  "ExamAttempt", "TopicTestAttempt", "RandomTestAttempt", "RandomTestAnswer", "FinalExamAttempt", "Certificate", "AnswerLog",
  "SavedQuestion", "KeywordReview", "LessonProgress", "TopicKeywordsView", "WeeklyReset", "WeeklyResultArchive", "AnalyticsEvent",
  "AiReport", "AiReportMessage", "AiUsage", "AiStudentInsight",
  "ImportBatch", "ImportFile", "ImportTest", "ImportQuestion", "ImportImage", "ImageJob", "StorageObject", "AppSetting",
] as const;

interface DbIdentity {
  host: string;
  port: string;
  database: string;
}

/** URL'dan solishtirish uchun manzil (parol va parametrlar olinmaydi). */
export function dbIdentity(url: string): DbIdentity {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new GuardError("Baza manzili noto'g'ri formatda");
  }
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) throw new GuardError("Faqat postgresql:// manzil qabul qilinadi");
  return {
    host: parsed.hostname.toLowerCase().replace(/-pooler(?=\.)/, ""),
    port: parsed.port || "5432",
    database: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
  };
}

export class GuardError extends Error {}

/** Ishga tushirishdan oldingi tekshiruvlar (bazaga ulanmasdan). */
export function checkTargets(sourceUrl: string | undefined, targetUrl: string | undefined): { source: DbIdentity; target: DbIdentity } {
  if (!sourceUrl || !targetUrl) throw new GuardError("STAGING_COPY_SOURCE_URL va STAGING_COPY_TARGET_URL kerak");
  const source = dbIdentity(sourceUrl);
  const target = dbIdentity(targetUrl);
  if (target.database !== TARGET_DB_NAME) throw new GuardError(`Maqsad bazaning nomi aynan "${TARGET_DB_NAME}" bo'lishi kerak`);
  if (source.host === target.host && source.port === target.port && source.database === target.database) {
    throw new GuardError("Maqsad manzili manba bilan bir xil");
  }
  if (sourceUrl.trim() === targetUrl.trim()) throw new GuardError("Maqsad manzili manba bilan bir xil");
  return { source, target };
}

/** Xato matnidan manzil va parollarni olib tashlaydi. */
export function sanitize(message: string): string {
  return message
    .replace(/postgres(ql)?:\/\/\S+/gi, "<manzil>")
    .replace(/(password|user|host)=\S+/gi, "$1=<yashirin>")
    .replace(/\b[\w.-]+\.(neon\.tech|amazonaws\.com|vercel-storage\.com)\b/gi, "<host>");
}

const MEDIA_ID = /\/media\/([0-9a-f-]{36})/i;

/** Rasm manzili: faqat https (lokalda http://localhost), yo'lsiz; oxiridagi "/" olib tashlanadi. */
export function imageBase(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new GuardError("STAGING_COPY_IMAGE_BASE_URL noto'g'ri formatda");
  }
  const local = parsed.protocol === "http:" && parsed.hostname === "localhost";
  if (parsed.protocol !== "https:" && !local) throw new GuardError("STAGING_COPY_IMAGE_BASE_URL https bo'lishi kerak");
  if (parsed.pathname !== "/" || parsed.search || parsed.username || parsed.password) throw new GuardError("STAGING_COPY_IMAGE_BASE_URL faqat manzil (yo'lsiz) bo'lishi kerak");
  return parsed.origin;
}

/** Nisbiy rasm havolasini absolyut qiladi (absolyutlar o'zgarmaydi). */
export function absolutize(url: string | null, base: string | null): string | null {
  if (!url || !base) return url;
  return /^\/(images|media)\//.test(url) ? `${base}${url}` : url;
}

interface Snapshot {
  groups: Prisma.TestGroupCreateManyInput[];
  topics: Prisma.TopicCreateManyInput[];
  questions: Prisma.QuestionCreateManyInput[];
  options: Prisma.OptionCreateManyInput[];
  keywords: Prisma.QuestionKeywordCreateManyInput[];
  videos: Prisma.LessonVideoCreateManyInput[];
  media: Prisma.MediaAssetCreateManyInput[];
}

/** Manbadan o'qish — faqat READ ONLY tranzaksiyada. */
async function readSource(source: PrismaClient, base: string | null): Promise<Snapshot> {
  return source.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const [{ transaction_read_only: ro }] = await tx.$queryRawUnsafe<{ transaction_read_only: string }[]>("SHOW transaction_read_only");
      if (ro !== "on") throw new GuardError("Manba tranzaksiyasi READ ONLY emas — to'xtatildi");

      // Chiqarilgan kontent: kurs mavzulari va nashr qilingan to'plamlar (o'chirilmaganlar).
      const topics = await tx.topic.findMany({
        where: { deletedAt: null, OR: [{ kind: "course" }, { kind: "collection", published: true }] },
        orderBy: { createdAt: "asc" },
      });
      const topicIds = topics.map((t) => t.id);
      const groupIds = [...new Set(topics.map((t) => t.groupId).filter((id): id is string => Boolean(id)))];
      // `isTickets` (v2) manba (production) sxemasida hali bo'lmasligi mumkin — o'qilmaydi,
      // v2 migratsiyasidagi qoida bilan nomdan hisoblanadi (20261223160000_test_group_tickets).
      const groups = (await tx.testGroup.findMany({ where: { id: { in: groupIds }, deletedAt: null }, omit: { isTickets: true } })).map((g) => ({
        ...g,
        isTickets: TICKET_GROUP_NAME.test(g.name),
      }));
      const questions = await tx.question.findMany({ where: { topicId: { in: topicIds }, deletedAt: null } });
      const questionIds = questions.map((q) => q.id);
      const options = await tx.option.findMany({ where: { questionId: { in: questionIds }, archivedAt: null } });
      const keywords = await tx.questionKeyword.findMany({ where: { questionId: { in: questionIds } } });
      const videos = await tx.lessonVideo.findMany();
      const mediaIds = new Set<string>();
      for (const q of questions) {
        if (q.imageAssetId) mediaIds.add(q.imageAssetId);
        for (const url of [q.imageUrl, q.imageSmallUrl]) {
          const m = url ? MEDIA_ID.exec(url) : null;
          if (m) mediaIds.add(m[1]);
        }
      }
      // Rasm manzili berilgan — baytlar ko'chirilmaydi (production'dan o'qiladi).
      const media = base ? [] : await tx.mediaAsset.findMany({ where: { id: { in: [...mediaIds] }, public: true } });

      const liveGroups = new Set(groups.map((g) => g.id));
      return {
        // Admin id'lari (createdById va h.k.) ko'chirilmaydi — staging'da bunday adminlar yo'q.
        groups: groups.map((g) => ({ ...g, createdById: null })),
        topics: topics.map((t) => ({ ...t, groupId: t.groupId && liveGroups.has(t.groupId) ? t.groupId : null })),
        questions: questions.map((q) => ({ ...q, deletedById: null, imageUrl: absolutize(q.imageUrl, base), imageSmallUrl: absolutize(q.imageSmallUrl, base) })),
        options: options.map((o) => ({ ...o, archivedById: null })),
        keywords: keywords.map((k) => ({ ...k, highlights: k.highlights as Prisma.InputJsonValue })),
        videos: videos.map((v) => ({ ...v, updatedById: null })),
        media: media.map((m) => ({ ...m, createdById: null, sourceId: null })),
      };
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
}

function counts(s: Snapshot): Record<(typeof ALLOWED_TABLES)[number], number> {
  return {
    TestGroup: s.groups.length,
    Topic: s.topics.length,
    Question: s.questions.length,
    Option: s.options.length,
    QuestionKeyword: s.keywords.length,
    LessonVideo: s.videos.length,
    MediaAsset: s.media.length,
  };
}

/** Maqsad bazaning nomini serverdan ham tekshiradi. */
async function assertTargetDatabase(target: PrismaClient): Promise<void> {
  const [{ db }] = await target.$queryRawUnsafe<{ db: string }[]>("SELECT current_database() AS db");
  if (db !== TARGET_DB_NAME) throw new GuardError(`Maqsad bazaning nomi aynan "${TARGET_DB_NAME}" emas`);
}

async function writeTarget(target: PrismaClient, s: Snapshot): Promise<void> {
  const CHUNK = 1000;
  const chunks = <T>(rows: T[]) => Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) => rows.slice(i * CHUNK, (i + 1) * CHUNK));
  await target.$transaction(
    async (tx) => {
      // Mavzular to'liq almashtiriladi (savollar, variantlar, kalit so'zlar kaskad bilan).
      await tx.topic.deleteMany({});
      await tx.testGroup.deleteMany({});
      for (const part of chunks(s.groups)) await tx.testGroup.createMany({ data: part });
      for (const part of chunks(s.topics)) await tx.topic.createMany({ data: part });
      for (const part of chunks(s.questions)) await tx.question.createMany({ data: part });
      for (const part of chunks(s.options)) await tx.option.createMany({ data: part });
      for (const part of chunks(s.keywords)) await tx.questionKeyword.createMany({ data: part });
      // Videolar va rasmlar — id bo'yicha qo'shish/yangilash (boshqalari tegilmaydi).
      for (const v of s.videos) await tx.lessonVideo.upsert({ where: { lessonId: v.lessonId }, create: v, update: v });
      for (const part of chunks(s.media.map((m) => m.id as string))) await tx.mediaAsset.deleteMany({ where: { id: { in: part } } });
      for (const m of s.media) await tx.mediaAsset.create({ data: m });
    },
    { timeout: 600_000, maxWait: 20_000 },
  );
}

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const sourceUrl = process.env.STAGING_COPY_SOURCE_URL;
  const targetUrl = process.env.STAGING_COPY_TARGET_URL;
  checkTargets(sourceUrl, targetUrl);
  const base = imageBase(process.env.STAGING_COPY_IMAGE_BASE_URL);

  const source = new PrismaClient({ datasourceUrl: sourceUrl, log: [] });
  const target = new PrismaClient({ datasourceUrl: targetUrl, log: [] });
  try {
    await assertTargetDatabase(target);
    const snapshot = await readSource(source, base);
    const planned = counts(snapshot);
    const [targetTopics, targetGroups] = await Promise.all([target.topic.count(), target.testGroup.count()]);

    console.log(apply ? "Rejim: YOZISH (--apply)" : "Rejim: dry-run (hech narsa yozilmaydi; yozish uchun --apply)");
    console.log("Manbadan o'qiladi (READ ONLY):");
    for (const [table, n] of Object.entries(planned)) console.log(`  ${table.padEnd(16)} ${n}`);
    console.log(base ? "Rasmlar: havolalar production manziliga absolyut (baytlar ko'chirilmaydi)" : "Rasmlar: nisbiy havolalar + ommaviy MediaAsset nusxasi");
    console.log(`Maqsadda almashtiriladi: ${targetTopics} ta mavzu, ${targetGroups} ta guruh (kaskad: ularning savollari va staging natijalari)`);

    if (!apply) return;
    await writeTarget(target, snapshot);
    const after = { Topic: await target.topic.count(), Question: await target.question.count(), Option: await target.option.count() };
    console.log("Yozildi. Maqsadda hozir:", after);
  } finally {
    await Promise.allSettled([source.$disconnect(), target.$disconnect()]);
  }
}

if (require.main === module) {
  main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`To'xtatildi: ${sanitize(message)}`);
    process.exit(1);
  });
}
