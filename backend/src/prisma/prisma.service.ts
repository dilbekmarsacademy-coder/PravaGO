import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { activeOptionsExtension } from "./active-options.extension";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super();
    // Arxivlangan variantlar hech qayerda chiqmasligi uchun markaziy filtr (active-options.extension.ts).
    // Kengaytirilgan klient asl obyekt ustidagi proxy: NestJS hayot sikli metodlari va
    // interaktiv tranzaksiyalar (tx) ham shu filtr bilan ishlaydi.
    return this.$extends(activeOptionsExtension) as unknown as PrismaService;
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
