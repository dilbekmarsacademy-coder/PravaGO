import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { AuditService } from "../admin/audit.service";
import type { AdminUser } from "../admin/admin-request";
import { PrismaService } from "../prisma/prisma.service";
import { avatarUrl } from "./leaderboard.service";

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_SIZE = 256;

/** Faylning haqiqiy turi — kengaytma yoki Content-Type'ga ishonilmaydi (sehrli baytlar). */
export function sniffImageType(buf: Buffer): "jpeg" | "png" | "webp" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  return null;
}

const bad = (code: string, message: string) => new BadRequestException({ statusCode: 400, code, message });

@Injectable()
export class AvatarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async upload(userId: string, file: Express.Multer.File | undefined): Promise<{ avatarUrl: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { registeredAt: true, avatarAssetId: true } });
    if (!user?.registeredAt) throw new ForbiddenException({ statusCode: 403, code: "NOT_REGISTERED", message: "Avval ro'yxatdan o'ting" });
    if (!file?.buffer?.length) throw bad("AVATAR_FILE_REQUIRED", "Rasm tanlang");
    if (file.buffer.length > AVATAR_MAX_BYTES) throw bad("AVATAR_TOO_LARGE", "Rasm 5 MB dan oshmasin");
    const type = sniffImageType(file.buffer);
    if (!type) throw bad("AVATAR_BAD_TYPE", "Faqat JPG, PNG yoki WebP rasm");

    let data: Buffer;
    try {
      // EXIF yo'nalishi qo'llanadi, so'ng barcha metama'lumot (EXIF, GPS, ICC) tashlanadi — sharp standart holatda saqlamaydi.
      data = await sharp(file.buffer, { limitInputPixels: 40_000_000, failOn: "error" })
        .rotate()
        .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover", position: "attention" })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw bad("AVATAR_BAD_IMAGE", "Rasm o'qilmadi — boshqa fayl tanlang");
    }

    const asset = await this.prisma.$transaction(async (tx) => {
      const created = await tx.mediaAsset.create({
        data: { kind: "avatar", mime: "image/webp", width: AVATAR_SIZE, height: AVATAR_SIZE, size: data.length, sha256: createHash("sha256").update(data).digest("hex"), public: true, data: new Uint8Array(data), createdById: null },
        select: { id: true },
      });
      await tx.user.update({ where: { id: userId }, data: { avatarAssetId: created.id } });
      if (user.avatarAssetId) await tx.mediaAsset.deleteMany({ where: { id: user.avatarAssetId, kind: "avatar" } });
      return created;
    });
    return { avatarUrl: avatarUrl(asset.id)! };
  }

  async remove(userId: string): Promise<{ avatarUrl: null }> {
    await this.clear(userId);
    return { avatarUrl: null };
  }

  async adminRemove(admin: AdminUser, ip: string, userId: string): Promise<{ avatarUrl: null }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { avatarAssetId: true } });
    if (!user) throw new NotFoundException();
    await this.clear(userId);
    await this.audit.log(admin, ip, { action: "user.avatar_remove", entityType: "user", entityId: userId, before: { avatarAssetId: user.avatarAssetId }, after: { avatarAssetId: null } });
    return { avatarUrl: null };
  }

  private async clear(userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.findUnique({ where: { id: userId }, select: { avatarAssetId: true } });
      if (!u?.avatarAssetId) return;
      await tx.user.update({ where: { id: userId }, data: { avatarAssetId: null } });
      await tx.mediaAsset.deleteMany({ where: { id: u.avatarAssetId, kind: "avatar" } });
    });
  }
}
