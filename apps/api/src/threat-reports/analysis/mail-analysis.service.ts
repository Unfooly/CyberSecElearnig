import { ForbiddenException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { KeyedMutex } from '../../common/keyed-mutex';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { AnalyzeMailDto, LINK_TEXT_SENT_LENGTH } from '../dto/analyze-mail.dto';
import { MailAnalysisResult, parseMailAnalysis } from './analysis-parser';
import { MailAnalyzer, MailAnalyzerUnavailableError, MailForAnalysis } from './mail-analyzer';

/** Limity (plan D-288): osoba - 20 ocen na godzinę; organizacja - 200 na dobę (okna kroczące). */
export const USER_HOURLY_LIMIT = 20;
export const ORGANIZATION_DAILY_LIMIT = 200;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const MAIL_ANALYSIS_DISABLED = {
  code: 'MAIL_ANALYSIS_DISABLED',
  message: 'Ocena przez AI nie jest włączona w Twojej organizacji.',
};
export const MAIL_ANALYSIS_UNAVAILABLE = {
  code: 'MAIL_ANALYSIS_UNAVAILABLE',
  message: 'Ocena przez AI jest chwilowo niedostępna. Spróbuj ponownie za kilka minut.',
};
export const MAIL_ANALYSIS_FAILED = {
  code: 'MAIL_ANALYSIS_FAILED',
  message: 'Nie udało się ocenić tej wiadomości. Jeśli wydaje Ci się podejrzana, zgłoś ją.',
};

/** Nagłówki istotne dla oceny nadawcy. Bez adresatów (To, Cc) i tras (Received) - minimalizacja danych wysyłanych do dostawcy AI. */
const ANALYSIS_HEADER_NAMES = new Set(['from', 'sender', 'reply-to', 'return-path', 'authentication-results', 'received-spf', 'dkim-signature', 'date', 'x-mailer', 'message-id']);
/**
 * Tych nagłówków bierzemy tylko PIERWSZE wystąpienie: Authentication-Results i Received-SPF dopisuje serwer odbiorcy (niższe mógł
 * wpisać nadawca); DKIM-Signature dopisuje nadawca - tu pierwsze wystąpienie to tylko ograniczenie objętości.
 */
const FIRST_ONLY = new Set(['authentication-results', 'received-spf', 'dkim-signature']);
const HEADER_LINE_MAX = 1000;
const HEADERS_TOTAL_MAX = 5000;

export function pickAnalysisHeaders(raw: string): string {
  const unfolded = raw.replace(/\r?\n[ \t]+/g, ' ');
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0 || colon > 80) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    if (!ANALYSIS_HEADER_NAMES.has(name) || (FIRST_ONLY.has(name) && seen.has(name))) continue;
    seen.add(name);
    lines.push(line.slice(0, HEADER_LINE_MAX));
  }
  return lines.join('\n').slice(0, HEADERS_TOTAL_MAX);
}

/**
 * Ocena maila przez AI z okienka „Sprawdź maila” (D-288), wyłącznie przez token dodatku. Kolejność: (1) dostawca skonfigurowany;
 * (2) w transakcji organizacji: ocena włączona przez ORG_ADMIN, limity osoby i organizacji, rezerwacja wiersza (blokada doradcza
 * organizacji - licznik i wstawienie atomowo); (3) wywołanie dostawcy - jego awaria zwalnia rezerwację; (4) odpowiedź walidowana.
 * Treść maila i wynik nie są zapisywane ani logowane.
 */
@Injectable()
export class MailAnalysisService {
  private readonly logger = new Logger(MailAnalysisService.name);
  private readonly reserveLock = new KeyedMutex();

  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly analyzer: MailAnalyzer,
  ) {}

  /** Czy okienko ma pokazać „Oceń dokładniej (AI)”: dostawca skonfigurowany i organizacja włączyła ocenę. */
  async isAvailable(organizationId: string): Promise<boolean> {
    if (!this.analyzer.isConfigured()) return false;
    const organization = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.organization.findUnique({ where: { id: organizationId }, select: { mailAnalysisAiEnabled: true } }),
    );
    return organization?.mailAnalysisAiEnabled === true;
  }

  async analyze(user: AuthenticatedUser, dto: AnalyzeMailDto, now = new Date()): Promise<MailAnalysisResult> {
    if (!this.analyzer.isConfigured()) {
      throw new ServiceUnavailableException(MAIL_ANALYSIS_UNAVAILABLE);
    }
    const reservationId = await this.reserve(user, now);

    const mail: MailForAnalysis = {
      sender: dto.sender,
      subject: dto.subject,
      body: dto.body ?? '',
      headers: pickAnalysisHeaders(dto.headers ?? ''),
      links: (dto.links ?? []).map((link) => ({ href: link.href, text: link.text.slice(0, LINK_TEXT_SENT_LENGTH) })),
    };
    let outcome;
    try {
      outcome = await this.analyzer.analyze(mail);
    } catch (error) {
      if (error instanceof MailAnalyzerUnavailableError) {
        await this.release(user.organizationId, reservationId);
        throw new ServiceUnavailableException(MAIL_ANALYSIS_UNAVAILABLE);
      }
      throw error;
    }
    if (outcome.kind !== 'ok') {
      this.logger.log(`Ocena maila AI: ${outcome.kind === 'refused' ? 'odmowa modelu' : 'odpowiedź niepełna'} (organizacja ${user.organizationId}).`);
      throw new UnprocessableEntityException(MAIL_ANALYSIS_FAILED);
    }
    const result = parseMailAnalysis(outcome.json);
    if (!result) {
      this.logger.log(`Ocena maila AI: odpowiedź odrzucona przez walidację (organizacja ${user.organizationId}).`);
      throw new UnprocessableEntityException(MAIL_ANALYSIS_FAILED);
    }
    return result;
  }

  private async reserve(user: AuthenticatedUser, now: Date): Promise<string> {
    const { organizationId, userId } = user;
    // Kolejka w procesie (bez zajmowania połączeń z puli na czas czekania na blokadę doradczą) - jak przy zgłoszeniach.
    return this.reserveLock.run(organizationId, () => this.reserveInTransaction(organizationId, userId, now));
  }

  private async reserveInTransaction(organizationId: string, userId: string, now: Date): Promise<string> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Jawny warunek na id organizacji z tokenu (tabela organizations nie ma RLS).
      const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { mailAnalysisAiEnabled: true } });
      if (organization?.mailAnalysisAiEnabled !== true) {
        throw new ForbiddenException(MAIL_ANALYSIS_DISABLED);
      }
      // Równoległe żądania organizacji po kolei: liczniki i wstawienie są atomowe.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`mail-analysis:${organizationId}`}))`;
      // Wiersze starsze niż doba nic już nie liczą - sprzątamy je tu (bez osobnego zadania w tle).
      await tx.mailAnalysisRequest.deleteMany({ where: { organizationId, createdAt: { lte: new Date(now.getTime() - DAY_MS) } } });
      const [userLastHour, organizationLastDay] = await Promise.all([
        tx.mailAnalysisRequest.count({ where: { organizationId, userId, createdAt: { gt: new Date(now.getTime() - HOUR_MS) } } }),
        tx.mailAnalysisRequest.count({ where: { organizationId, createdAt: { gt: new Date(now.getTime() - DAY_MS) } } }),
      ]);
      if (userLastHour >= USER_HOURLY_LIMIT) {
        throw new HttpException(
          { code: 'MAIL_ANALYSIS_LIMIT', message: `Wykorzystano limit ${USER_HOURLY_LIMIT} ocen AI na godzinę. Spróbuj później.` },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (organizationLastDay >= ORGANIZATION_DAILY_LIMIT) {
        throw new HttpException(
          { code: 'MAIL_ANALYSIS_LIMIT', message: 'Twoja organizacja wykorzystała dzienny limit ocen AI. Spróbuj jutro.' },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const reservation = await tx.mailAnalysisRequest.create({ data: { organizationId, userId, createdAt: now }, select: { id: true } });
      return reservation.id;
    });
  }

  private async release(organizationId: string, reservationId: string): Promise<void> {
    try {
      await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
        tx.mailAnalysisRequest.deleteMany({ where: { id: reservationId, organizationId } }),
      );
    } catch {
      // Klient i tak dostaje 503; niezwolnione miejsce wygasa samo.
    }
  }
}
