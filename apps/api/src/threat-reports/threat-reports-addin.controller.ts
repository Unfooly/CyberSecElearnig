import { Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateThreatReportDto } from './dto/create-threat-report.dto';
import { ReportAddinTokenGuard } from './report-addin-token.guard';
import { ReportAddinTokensService } from './report-addin-tokens.service';
import { ThreatReportsService } from './threat-reports.service';

/**
 * Limity per adres IP (globalny ProxyAwareThrottlerGuard) są tu WYSOKIE celowo: dodatek woła z klientów Outlooka całej firmy, zwykle
 * zza jednego adresu NAT - przy kampanii wysłanej do wszystkich albo prawdziwej fali phishingu niski limit per IP zablokowałby
 * zgłoszenia całej firmy. Właściwe limity są per osoba w bazie (5 zgłoszeń na godzinę, 20 na dobę - ThreatReportsService), a
 * nieznany token odpada na kształcie lub jednym odczycie po hashu (256 bitów - nie do zgadnięcia).
 */
const ADDIN_REPORT_THROTTLE = { default: { limit: 120, ttl: 60_000 } };
const ADDIN_READ_THROTTLE = { default: { limit: 300, ttl: 60_000 } };

/**
 * Trasy dodatku „Zgłoś phishing” w Outlooku (D-285), uwierzytelniane WYŁĄCZNIE tokenem dodatku (nagłówek X-Report-Token), nie
 * sesją: zgłoszenie, informacja, czyje to połączenie, i odłączenie własnego połączenia. NIE dopisuj tu tras czytających dane
 * organizacji - token jest tylko do zgłaszania (RolesGuard i tak odrzuca użytkownika z tokenu dodatku). Zgłoszenie idzie tą samą
 * ścieżką co formularz w panelu (limity per osoba, dopasowanie do symulacji, maskowanie linków, retencja) - różni się polem `source`.
 */
@Controller('threat-reports/addin')
@UseGuards(ReportAddinTokenGuard)
export class ThreatReportsAddinController {
  constructor(
    private readonly reports: ThreatReportsService,
    private readonly tokens: ReportAddinTokensService,
  ) {}

  /** Dla okienka dodatku: „Połączono jako …”. Tylko adres e-mail właściciela tokenu. */
  @Get('me')
  @Throttle(ADDIN_READ_THROTTLE)
  @Header('Cache-Control', 'no-store')
  me(@CurrentUser() user: AuthenticatedUser) {
    return { email: user.email };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Throttle(ADDIN_REPORT_THROTTLE)
  @Header('Cache-Control', 'no-store')
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateThreatReportDto) {
    return this.reports.submit(user, dto, new Date(), 'OUTLOOK_ADDIN');
  }

  /** „Rozłącz” w dodatku: token odwołuje sam siebie (np. współdzielony komputer). */
  @Delete('session')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle(ADDIN_REPORT_THROTTLE)
  disconnect(@CurrentUser() user: AuthenticatedUser) {
    return this.tokens.revokeSelf(user);
  }
}
