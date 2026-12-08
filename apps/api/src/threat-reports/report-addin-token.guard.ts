import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ReportAddinTokensService } from './report-addin-tokens.service';

/** Nagłówek z tokenem dodatku (D-285). Osobny od `Authorization`: token nie jest JWT i nie może trafić do JwtAuthGuard. */
export const REPORT_TOKEN_HEADER = 'x-report-token';

/**
 * Uwierzytelnienie tokenem dodatku „Zgłoś phishing” (D-285). Używany WYŁĄCZNIE na ThreatReportsAddinController - token
 * pozwala tylko zgłosić wiadomość, poprosić o jej ocenę przez AI (D-288, gdy organizacja ją włączyła), sprawdzić, czyje to
 * połączenie, i odłączyć samego siebie. Ustawia `request.user` jak JwtStrategy (organizacja, id
 * i rola z bazy, nie z żądania). Globalny ActiveOrganizationGuard tu nie działa (brak Bearer) - status organizacji, konta i
 * unieważnienie sesji sprawdza ReportAddinTokensService.authenticate.
 */
@Injectable()
export class ReportAddinTokenGuard implements CanActivate {
  constructor(private readonly tokens: ReportAddinTokensService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: unknown }>();
    const header = request.headers[REPORT_TOKEN_HEADER];
    request.user = await this.tokens.authenticate(typeof header === 'string' ? header : undefined);
    return true;
  }
}
