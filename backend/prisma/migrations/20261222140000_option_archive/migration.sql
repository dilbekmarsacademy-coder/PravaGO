-- Variantni yumshoq o'chirish (arxiv). Faqat bo'sh (nullable) ustunlar qo'shiladi:
-- mavjud qatorlar o'zgarmaydi, eski kod yangi ustunlarni e'tiborsiz qoldiradi.
ALTER TABLE "Option" ADD COLUMN "archivedAt" TIMESTAMPTZ(3);
ALTER TABLE "Option" ADD COLUMN "archivedById" VARCHAR(64);
