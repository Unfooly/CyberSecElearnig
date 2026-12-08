import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { AnthropicMailAnalyzer } from './analysis/anthropic-mail-analyzer';
import { MailAnalysisService } from './analysis/mail-analysis.service';
import { MailAnalyzer } from './analysis/mail-analyzer';
import { JobsModule } from '../jobs/jobs.module';
import { PhishingModule } from '../phishing/phishing.module';
import { ThreatReportInboxController } from './threat-report-inbox.controller';
import { ThreatReportInboxService } from './threat-report-inbox.service';
import { ThreatReportNotificationService } from './threat-report-notification.service';
import { ThreatReportRetentionService } from './threat-report-retention.service';
import { ReportAddinTokenGuard } from './report-addin-token.guard';
import { ReportAddinTokensController } from './report-addin-tokens.controller';
import { ReportAddinTokensService } from './report-addin-tokens.service';
import { ThreatReportsAddinController } from './threat-reports-addin.controller';
import { ThreatReportsController } from './threat-reports.controller';
import { ThreatReportsService } from './threat-reports.service';

// Zgłaszanie podejrzanych wiadomości przez pracowników + skrzynka zgłoszeń + powiadomienia. Maile idą przez EmailService
// (transakcyjny); ten moduł NIE używa transportu symulacji phishingowych.
@Module({
  imports: [JobsModule, PhishingModule, EmailModule],
  controllers: [ThreatReportsController, ThreatReportInboxController, ThreatReportsAddinController, ReportAddinTokensController],
  providers: [
    ThreatReportsService,
    ThreatReportInboxService,
    ThreatReportNotificationService,
    ThreatReportRetentionService,
    ReportAddinTokensService,
    ReportAddinTokenGuard,
    MailAnalysisService,
    // Ocena maila przez AI (D-288) za portem: Claude API w aplikacji, atrapa w testach. Bez ANTHROPIC_API_KEY wyłączona.
    { provide: MailAnalyzer, useClass: AnthropicMailAnalyzer },
  ],
})
export class ThreatReportsModule {}
