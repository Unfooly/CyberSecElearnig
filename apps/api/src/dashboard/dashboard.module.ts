import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { JobsModule } from '../jobs/jobs.module';
import { PhishingModule } from '../phishing/phishing.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { RiskService } from './risk.service';
import { InsightsService } from './insights.service';
import { StandingService } from './standing.service';
import { RiskSnapshotService } from './risk-snapshot.service';
import { RiskGroupReactionSettingsService } from './reactions/risk-group-reaction-settings.service';
import { RiskGroupReactionsService } from './reactions/risk-group-reactions.service';

@Module({
  imports: [PhishingModule, JobsModule, EmailModule],
  controllers: [DashboardController],
  providers: [
    DashboardService,
    RiskService,
    RiskSnapshotService,
    InsightsService,
    StandingService,
    RiskGroupReactionSettingsService,
    RiskGroupReactionsService,
  ],
})
export class DashboardModule {}
