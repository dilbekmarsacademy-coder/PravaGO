import { NestApplication } from "@nestjs/core";

// Supertest tinglamayotgan serverni har so'rovda `listen(0)` bilan barcha
// manzillarda ochib, 127.0.0.1 ga murojaat qiladi. macOS'da boshqa dastur o'sha
// portni 127.0.0.1 da band qilib turgan bo'lsa ham bunday listen muvaffaqiyatli
// bo'ladi va so'rov begona serverga ketadi (tasodifiy 404 — Payme e2e shu bilan
// yiqilgan). Shuning uchun test ilovasi `init()` dan keyin bir marta faqat
// 127.0.0.1 da tinglaydi: tizim band portni bermaydi, supertest shu manzilni ishlatadi.
const init = NestApplication.prototype.init;
NestApplication.prototype.init = async function (this: NestApplication) {
  const app = await init.call(this);
  const server = this.getHttpServer() as { listening?: boolean };
  if (!server.listening) await this.listen(0, "127.0.0.1");
  return app;
};
