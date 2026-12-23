import { Module } from "@nestjs/common";
import { AdminMockExamController, MockExamController } from "./mock-exam.controller";
import { MockExamService } from "./mock-exam.service";

@Module({
  controllers: [MockExamController, AdminMockExamController],
  providers: [MockExamService],
  exports: [MockExamService],
})
export class MockExamModule {}
