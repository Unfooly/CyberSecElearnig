import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module';
import { PhishingModule } from '../phishing/phishing.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { RiskService } from './risk.service';
import { InsightsService } from './insights.service';
import { RiskSnapshotService } from './risk-snapshot.service';

@Module({
  imports: [PhishingModule, JobsModule],
  controllers: [DashboardController],
  providers: [DashboardService, RiskService, RiskSnapshotService, InsightsService],
})
export class DashboardModule {}
