import { Module } from "@nestjs/common";
import { PaymentsModule } from "../payments/payments.module";
import { AccountController } from "./account.controller";
import { ContentStatsController } from "./content-stats.controller";
import { KabinetService } from "./kabinet.service";
import { AccountService } from "./account.service";

@Module({
  imports: [PaymentsModule],
  controllers: [AccountController, ContentStatsController],
  providers: [AccountService, KabinetService],
})
export class AccountModule {}
