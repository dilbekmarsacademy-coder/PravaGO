import { describe, expect, it } from "vitest";
import { ALLOWED_TABLES, FORBIDDEN_TABLES, GuardError, absolutize, checkTargets, imageBase, sanitize } from "../scripts/staging-copy-content";

// Staging kontent ko'chirish skriptining himoyalari (bazaga ulanmasdan).

const PROD = "postgresql://owner:secret@ep-prod-123.eu-central-1.aws.neon.tech/neondb?sslmode=require";
const STAGING = "postgresql://owner:secret2@ep-stage-456.eu-central-1.aws.neon.tech/staging?sslmode=require";

describe("staging-copy-content himoyalari", () => {
  it("maqsad nomi aynan 'staging' bo'lishi shart", () => {
    expect(() => checkTargets(PROD, STAGING.replace("/staging", "/neondb"))).toThrow(GuardError);
    expect(() => checkTargets(PROD, STAGING.replace("/staging", "/staging2"))).toThrow(GuardError);
    expect(() => checkTargets(PROD, STAGING.replace("/staging", "/Staging"))).toThrow(GuardError);
    expect(checkTargets(PROD, STAGING).target.database).toBe("staging");
  });

  it("manba va maqsad bir xil bo'lsa to'xtaydi (pooler farqi ham)", () => {
    const sameAsTarget = STAGING.replace("secret2", "other");
    expect(() => checkTargets(sameAsTarget, STAGING)).toThrow("bir xil");
    expect(() => checkTargets(STAGING.replace("ep-stage-456", "ep-stage-456-pooler"), STAGING)).toThrow("bir xil");
    expect(() => checkTargets(STAGING, STAGING)).toThrow("bir xil");
  });

  it("manzillar yo'q yoki noto'g'ri — to'xtaydi", () => {
    expect(() => checkTargets(undefined, STAGING)).toThrow(GuardError);
    expect(() => checkTargets(PROD, undefined)).toThrow(GuardError);
    expect(() => checkTargets(PROD, "mysql://x@y/staging")).toThrow(GuardError);
  });

  it("ruxsat ro'yxatida foydalanuvchi, seans, to'lov, natija, audit va AI import jadvallari yo'q", () => {
    for (const table of FORBIDDEN_TABLES) expect(ALLOWED_TABLES as readonly string[]).not.toContain(table);
    expect([...ALLOWED_TABLES].sort()).toEqual(["LessonVideo", "MediaAsset", "Option", "Question", "QuestionKeyword", "TestGroup", "Topic"]);
  });

  it("xato matnida manzil va parol chiqmaydi", () => {
    const out = sanitize(`Can't reach database server at ${PROD} (host=ep-prod-123.eu-central-1.aws.neon.tech password=secret)`);
    expect(out).not.toContain("secret");
    expect(out).not.toContain("neon.tech");
    expect(out).not.toContain("postgresql://");
  });

  it("rasm manzili: faqat https origin; nisbiy havolalar absolyut bo'ladi", () => {
    expect(imageBase(undefined)).toBeNull();
    expect(imageBase("https://backend.example.com/")).toBe("https://backend.example.com");
    expect(() => imageBase("http://backend.example.com")).toThrow(GuardError);
    expect(() => imageBase("https://backend.example.com/images")).toThrow(GuardError);
    expect(absolutize("/media/abc.webp", "https://b.example")).toBe("https://b.example/media/abc.webp");
    expect(absolutize("/images/d1.webp", "https://b.example")).toBe("https://b.example/images/d1.webp");
    expect(absolutize("https://cdn.example/x.webp", "https://b.example")).toBe("https://cdn.example/x.webp");
    expect(absolutize("/media/abc.webp", null)).toBe("/media/abc.webp");
  });
});
