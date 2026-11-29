import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module';
import { PhishingModule } from '../phishing/phishing.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { RiskService } from './risk.service';
import { RiskSnapshotService } from './risk-snapshot.service';

@Module({
  imports: [PhishingModule, JobsModule],
  controllers: [DashboardController],
  providers: [DashboardService, RiskService, RiskSnapshotService],
})
export class DashboardModule {}
