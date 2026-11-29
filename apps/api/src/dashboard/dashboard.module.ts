import { Module } from '@nestjs/common';
import { PhishingModule } from '../phishing/phishing.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { RiskService } from './risk.service';

@Module({
  imports: [PhishingModule],
  controllers: [DashboardController],
  providers: [DashboardService, RiskService],
})
export class DashboardModule {}
