import { Body, Controller, Get, Header, Put, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@cyberszkolo/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { DashboardService } from './dashboard.service';
import { RiskService } from './risk.service';
import { InsightsService } from './insights.service';
import { StandingService } from './standing.service';
import { ExportQueryDto } from './dto/export-query.dto';
import { CalendarQueryDto } from './dto/dashboard-insights.dto';
import { DEFAULT_EVIDENCE_PERIOD, EvidenceQueryDto } from './dto/dashboard-standing.dto';
import { DashboardSummaryQueryDto, DEFAULT_SUMMARY_PERIOD } from './dto/dashboard-summary.dto';
import { UsersStatusQueryDto } from './dto/users-status-query.dto';
import { RiskGroupReactionSettingsService } from './reactions/risk-group-reaction-settings.service';
import { SetRiskGroupReactionsDto } from './reactions/risk-group-reactions.dto';

@Controller('dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly riskService: RiskService,
    private readonly insightsService: InsightsService,
    private readonly standingService: StandingService,
    private readonly reactionSettings: RiskGroupReactionSettingsService,
  ) {}

  @Get('overview')
  @Roles(Role.ORG_ADMIN)
  getOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboardService.getOverview(user.organizationId);
  }

  @Get('departments')
  @Roles(Role.ORG_ADMIN)
  getDepartmentBreakdown(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboardService.getDepartmentBreakdown(user.organizationId);
  }

  // Podsumowanie dashboardu (etap A2): KPI z poprzednim okresem i mini wykresami, trendy, moduły, rekomendacje - same agregaty.
  @Get('summary')
  @Roles(Role.ORG_ADMIN)
  getSummary(@CurrentUser() user: AuthenticatedUser, @Query() query: DashboardSummaryQueryDto) {
    return this.dashboardService.getSummary(user.organizationId, query.days ?? DEFAULT_SUMMARY_PERIOD);
  }

  // Karty etapu B1 (D-239): grupy ryzyka (liczby od progu), kalendarz symulacji bieżącego miesiąca, zgłoszenia od zespołu - bez osób.
  @Get('insights')
  @Roles(Role.ORG_ADMIN)
  getInsights(@CurrentUser() user: AuthenticatedUser, @Query() query: DashboardSummaryQueryDto) {
    return this.insightsService.getInsights(user.organizationId, query.days ?? DEFAULT_SUMMARY_PERIOD);
  }

  // Kalendarz symulacji wskazanego miesiąca (D-350, strzałki na karcie): te same stany dni i próg co w insights - bez osób.
  @Get('calendar')
  @Roles(Role.ORG_ADMIN)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store') // dane organizacji - bez cache przeglądarki i pośredników
  getCalendar(@CurrentUser() user: AuthenticatedUser, @Query() query: CalendarQueryDto) {
    return this.insightsService.getCalendar(user.organizationId, query.month);
  }

  // Osoby w grupach ryzyka (D-239): tylko przy włączonych wynikach osobowych, każdy odczyt w dzienniku wglądów (zakres RISK_GROUPS).
  @Get('risk-groups/people')
  @Roles(Role.ORG_ADMIN)
  @Throttle({ default: { limit: 30, ttl: 60_000 } }) // jak ryzyko osób - dziennik nie do zalania
  @Header('Cache-Control', 'no-store') // dane osobowe - bez cache przeglądarki i pośredników
  getRiskGroupPeople(@CurrentUser() user: AuthenticatedUser) {
    return this.insightsService.riskGroupPeople(user);
  }

  // Reakcje automatyczne grup ryzyka (D-244): ustawienia + kursy i ścieżki do wyboru (bez osób).
  @Get('risk-groups/reactions')
  @Roles(Role.ORG_ADMIN)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  getRiskGroupReactions(@CurrentUser() user: AuthenticatedUser) {
    return this.reactionSettings.get(user.organizationId);
  }

  // Zapis reakcji (D-244): kurs z katalogu, ścieżka tylko z organizacji z JWT (obca = nieznana, 400); każda zmiana w dzienniku ustawień.
  @Put('risk-groups/reactions')
  @Roles(Role.ORG_ADMIN)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  setRiskGroupReactions(@CurrentUser() user: AuthenticatedUser, @Body() dto: SetRiskGroupReactionsDto) {
    return this.reactionSettings.set(user, dto);
  }

  // Historia zmian reakcji (D-244): kto, kiedy, co - z dziennika `organization_settings_audit` (e-mail administratora - bez cache).
  @Get('risk-groups/reactions/history')
  @Roles(Role.ORG_ADMIN)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  getRiskGroupReactionHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.reactionSettings.history(user.organizationId);
  }

  // Karty etapu B2 (D-240): liga działów (punkty na osobę, działy od 5 aktywnych osób, z poszanowaniem leaderboardEnabled) i zgodność
  // (% osób z ukończonymi wymaganymi szkoleniami) - bez osób.
  @Get('standing')
  @Roles(Role.ORG_ADMIN)
  @Header('Cache-Control', 'no-store') // dane organizacji - bez cache przeglądarki i pośredników
  getStanding(@CurrentUser() user: AuthenticatedUser) {
    return this.standingService.getStanding(user.organizationId);
  }

  // Pakiet dowodów szkoleń (D-240): lista ukończeń z imieniem i nazwiskiem (jak status pracowników), agregaty kampanii od progu, ścieżki.
  @Get('evidence')
  @Roles(Role.ORG_ADMIN)
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) // ciężki odczyt (do 5000 wierszy) - nie do zalania
  @Header('Cache-Control', 'no-store') // dane osobowe - bez cache przeglądarki i pośredników
  getEvidence(@CurrentUser() user: AuthenticatedUser, @Query() query: EvidenceQueryDto) {
    return this.standingService.getEvidence(user.organizationId, query.days ?? DEFAULT_EVIDENCE_PERIOD);
  }

  @Get('stats/trends')
  @Roles(Role.ORG_ADMIN)
  getCompletionTrends(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboardService.getCompletionTrends(user.organizationId);
  }

  // Wskaźnik ryzyka ludzkiego (D-228): organizacja i działy (od progu liczebności), bez danych o osobach.
  @Get('risk')
  @Roles(Role.ORG_ADMIN)
  getRisk(@CurrentUser() user: AuthenticatedUser) {
    return this.riskService.overview(user);
  }

  // Ryzyko pojedynczych osób (D-230): tylko przy włączonych wynikach osobowych, każdy odczyt w dzienniku wglądów.
  @Get('risk/people')
  @Roles(Role.ORG_ADMIN)
  @Throttle({ default: { limit: 30, ttl: 60_000 } }) // jak wgląd w wyniki osobowe kampanii - dziennik nie do zalania
  @Header('Cache-Control', 'no-store') // dane osobowe - bez cache przeglądarki i pośredników
  getRiskPeople(@CurrentUser() user: AuthenticatedUser) {
    return this.riskService.people(user);
  }

  // Status pracowników (D-279): imiona, e-maile i postęp każdej osoby - jak ryzyko osób: tylko przy włączonych wynikach osobowych, każda
  // strona w dzienniku wglądów. Limit wyższy niż przy ryzyku osób: tabela ma wyszukiwanie, sortowanie i strony (każda to osobne żądanie).
  @Get('users-status')
  @Roles(Role.ORG_ADMIN)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store') // dane osobowe - bez cache przeglądarki i pośredników
  getUsersStatus(@CurrentUser() user: AuthenticatedUser, @Query() query: UsersStatusQueryDto) {
    return this.dashboardService.getUsersStatus(user, query);
  }

  // CSV z e-mailami i postępem każdej osoby (D-279) - ta sama ochrona co Status pracowników, eksport w dzienniku (EXPORTED).
  @Get('export')
  @Roles(Role.ORG_ADMIN)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  // ExportQueryDto/ValidationPipe odrzuca (400) każdy format poza "csv" -
  // PDF to osobne zadanie, jeśli będzie potrzebne.
  // Nagłówki pliku DOPIERO po udanym wygenerowaniu (nie @Header): dekorator działałby też na odpowiedzi błędu, a 403 w JSON-ie
  // byłoby serwowane jako pobieralny plik .csv (jak w phishing-results.controller.ts).
  async exportReport(@CurrentUser() user: AuthenticatedUser, @Query() query: ExportQueryDto, @Res({ passthrough: true }) response: Response) {
    const csv = await this.dashboardService.exportCsv(user, query.format ?? 'csv');
    response.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="raport-organizacja.csv"' });
    return csv;
  }

  // Jedyny endpoint w projekcie, który świadomie NIE filtruje po
  // organizationId requestera - RolesGuard sprawdza SUPER_ADMIN przed
  // wywołaniem serwisu (patrz DashboardService.getOrganizationsOverview).
  @Get('admin/organizations')
  @Roles(Role.SUPER_ADMIN)
  getOrganizationsOverview() {
    return this.dashboardService.getOrganizationsOverview();
  }
}
