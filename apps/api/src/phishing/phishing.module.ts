import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsModule } from '../jobs/jobs.module';
import { CampaignDraftsController } from './campaigns/campaign-drafts.controller';
import { CampaignDraftsService } from './campaigns/campaign-drafts.service';
import { CampaignReconcileService } from './campaigns/campaign-reconcile.service';
import { CampaignSenderService } from './campaigns/campaign-sender.service';
import { PhishingCampaignsController } from './campaigns/phishing-campaigns.controller';
import { PhishingCampaignsService } from './campaigns/phishing-campaigns.service';
import { BullPhishingSendQueue, PhishingSendQueue } from './campaigns/phishing-send-queue';
import { PhishingResultsController } from './results/phishing-results.controller';
import { PhishingResultsService } from './results/phishing-results.service';
import { ResultsSnapshotCache } from './results/results-snapshot-cache';
import { PhishingTrackingController } from './tracking/tracking.controller';
import { TrackingService } from './tracking/tracking.service';
import { PhishingConfigController } from './phishing-config.controller';
import { PhishingConfigService } from './phishing-config.service';
import { AnthropicDraftGenerator } from './generator/anthropic-draft-generator';
import { PhishingDraftGenerator } from './generator/phishing-draft-generator';
import { PhishingTemplateGeneratorService } from './generator/phishing-template-generator.service';
import { PhishingTemplatesController } from './phishing-templates.controller';
import { PhishingTemplatesService } from './phishing-templates.service';
import { PhishingMailTransport } from './transport/phishing-mail-transport';
import { createPhishingTransport } from './transport/transport-config';

// Symulacje phishingowe. Kolejne etapy modułu (śledzenie, wyniki) dochodzą tu.
// UWAGA: moduł NIE importuje EmailModule - maile symulacji idą wyłącznie przez PhishingMailTransport
// (osobny transport, osobne tokeny), a maile transakcyjne wyłącznie przez EmailService.
@Module({
  imports: [JobsModule],
  controllers: [PhishingTemplatesController, PhishingConfigController, PhishingCampaignsController, CampaignDraftsController, PhishingTrackingController, PhishingResultsController],
  providers: [
    TrackingService,
    PhishingResultsService,
    ResultsSnapshotCache,
    PhishingTemplatesService,
    PhishingTemplateGeneratorService,
    // Generator szkicu ze zrzutu (D-284) za portem: Claude API w aplikacji, atrapa w testach. Bez ANTHROPIC_API_KEY wyłączony.
    { provide: PhishingDraftGenerator, useClass: AnthropicDraftGenerator },
    PhishingConfigService,
    PhishingCampaignsService,
    CampaignDraftsService,
    CampaignSenderService,
    CampaignReconcileService,
    // Kolejka wysyłki za portem: BullMQ w aplikacji, atrapa w testach (bez czekania na realne opóźnienia).
    { provide: PhishingSendQueue, useClass: BullPhishingSendQueue },
    // Wymienny transport wybierany przez env (PHISHING_MAIL_TRANSPORT): mailersend | smtp | log.
    { provide: PhishingMailTransport, useFactory: (config: ConfigService) => createPhishingTransport(config), inject: [ConfigService] },
  ],
  exports: [PhishingTemplatesService, PhishingConfigService, PhishingMailTransport, PhishingResultsService],
})
export class PhishingModule {}
