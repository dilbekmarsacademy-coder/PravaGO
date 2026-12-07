import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { AuthService } from "../src/auth/auth.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { adminHeaders, configureAdminEnv, createTestAdmin } from "./helpers/admin";

// Texnik tanaffus (SITE_MAINTENANCE): o'quvchi/mehmon so'rovlari 503 SITE_MAINTENANCE,
// admin panel va to'lov tizimlari callback'lari ishlayveradi; o'chirilgach hammasi tiklanadi.
const ADMIN = "e2e-maintenance-admin";
const ADMIN_PASSWORD = "Maintenance-Admin-77";

let app: INestApplication;
let prisma: PrismaService;
let admin: Record<string, string>;
const createdUsers: string[] = [];

function http() {
  return request(app.getHttpServer());
}

beforeAll(async () => {
  await configureAdminEnv();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  prisma = app.get(PrismaService);
  await createTestAdmin(prisma, ADMIN, ADMIN_PASSWORD);
  admin = await adminHeaders(app, ADMIN, ADMIN_PASSWORD, "10.32.0.1");
});

afterEach(() => {
  delete process.env.SITE_MAINTENANCE;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
  await prisma.admin.deleteMany({ where: { login: ADMIN } });
  await app.close();
});

describe("texnik tanaffus", () => {
  it("yoqilganda: yangi sessiya ham, mavjud sessiya ham 503 SITE_MAINTENANCE oladi", async () => {
    const { token } = await app.get(AuthService).createAnonymousSession();
    const auth = { Authorization: `Bearer ${token}` };
    const session = await prisma.session.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    createdUsers.push(session.userId);

    process.env.SITE_MAINTENANCE = "true";
    const created = await http().post("/auth/session").expect(503);
    expect(created.body).toEqual({ statusCode: 503, code: "SITE_MAINTENANCE", message: "Sayt hozircha ish faoliyatida emas" });
    expect(created.headers["retry-after"]).toBe("3600");

    for (const path of ["/auth/check", "/topics", "/meta/reset-status"]) {
      const r = await http().get(path).set(auth);
      expect(r.status, path).toBe(503);
      expect(r.body.code, path).toBe("SITE_MAINTENANCE");
    }
    // Sessiyasiz so'rov ham.
    expect((await http().get("/auth/check")).body.code).toBe("SITE_MAINTENANCE");

    // O'chirilgach — o'sha sessiya bilan davom etadi.
    delete process.env.SITE_MAINTENANCE;
    await http().get("/auth/check").set(auth).expect(204);
  });

  it("admin panel va to'lov callback'lari tanaffusda ham ishlaydi", async () => {
    process.env.SITE_MAINTENANCE = "1";
    await http().get("/admin/stats/dashboard").set(admin).expect(200);
    const payme = await http().post("/payments/payme").send({});
    expect(payme.status).not.toBe(503);
    const click = await http().post("/payments/click/prepare").send({});
    expect(click.status).not.toBe(503);
    // `/administrator` kabi o'xshash yo'llar ochilmaydi.
    expect((await http().get("/adminx")).status).toBe(503);
  });

  it("o'chiq (yoki false) bo'lsa hech narsa o'zgarmaydi", async () => {
    process.env.SITE_MAINTENANCE = "false";
    const r = await http().post("/auth/session").expect(201);
    const session = await prisma.session.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    createdUsers.push(session.userId);
    expect(typeof r.body.token).toBe("string");
  });
});
