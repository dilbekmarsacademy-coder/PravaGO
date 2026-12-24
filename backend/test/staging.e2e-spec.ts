import "reflect-metadata";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { clickAvailable } from "../src/payments/click/click.config";
import { paymentsEnabled } from "../src/payments/payme/payme.config";

// Sinov sayti (STAGING=true): to'lov PAYMENTS_ENABLED=true bo'lsa ham o'chiq, javoblar noindex.
let app: INestApplication;
const prev = { STAGING: process.env.STAGING, PAYMENTS_ENABLED: process.env.PAYMENTS_ENABLED };

beforeAll(async () => {
  app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication();
  await app.init();
});
afterAll(async () => {
  for (const [k, v] of Object.entries(prev)) (v === undefined ? delete process.env[k] : (process.env[k] = v));
  await app.close();
});

describe("staging bayrog'i", () => {
  it("STAGING=true — to'lov o'chiq va X-Robots-Tag noindex; o'chiq bo'lsa — odatdagidek", async () => {
    process.env.PAYMENTS_ENABLED = "true";
    process.env.STAGING = "true";
    expect(paymentsEnabled()).toBe(false);
    expect(clickAvailable()).toBe(false);
    const res = await request(app.getHttpServer()).get("/meta/reset-status");
    expect(res.headers["x-robots-tag"]).toBe("noindex, nofollow");

    process.env.STAGING = "false";
    expect(paymentsEnabled()).toBe(true);
    const res2 = await request(app.getHttpServer()).get("/meta/reset-status");
    expect(res2.headers["x-robots-tag"]).toBeUndefined();
  });
});
