import { Module } from "@nestjs/common";
import { AdminCommunityController, CommunityController } from "./community.controller";
import { AvatarService } from "./avatar.service";
import { ExamReportsService } from "./exam-reports.service";
import { LeaderboardService } from "./leaderboard.service";
import { ReferralService } from "./referral.service";

/** v2: imtihonda tushgan savollar, referal, Bilimlar jangi, avatar. */
@Module({
  controllers: [CommunityController, AdminCommunityController],
  providers: [ExamReportsService, ReferralService, LeaderboardService, AvatarService],
  exports: [ReferralService, LeaderboardService],
})
export class CommunityModule {}
