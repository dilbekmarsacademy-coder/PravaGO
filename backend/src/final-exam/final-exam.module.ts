import { Module } from "@nestjs/common";
import { AccessModule } from "../access/access.module";
import { AdminModule } from "../admin/admin.module";
import { WeeklyResetModule } from "../weekly-reset/weekly-reset.module";
import { AdminFinalExamController, CertificatesController, FinalExamController, PublicCertificatesController } from "./final-exam.controller";
import { FinalExamService } from "./final-exam.service";

@Module({
  imports: [AccessModule, AdminModule, WeeklyResetModule],
  controllers: [FinalExamController, CertificatesController, PublicCertificatesController, AdminFinalExamController],
  providers: [FinalExamService],
})
export class FinalExamModule {}
