import { HttpStatus, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Role } from '@cyberszkolo/shared';
import { randomBytes } from 'crypto';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { SESSION_REVOKED_ERROR } from '../common/guards/active-organization.guard';
import { sha256Hex } from '../phishing/token-hash';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';

/** Ważność tokenu dodatku (decyzja właściciela 2026-12-08, D-285). */
export const REPORT_TOKEN_TTL_DAYS = 90;
/** Ile aktywnych tokenów (urządzeń z dodatkiem) może mieć jedna osoba; nadmiarowe najstarsze są odwoływane przy wydaniu nowego. */
export const MAX_ACTIVE_REPORT_TOKENS = 5;
/** Format tokenu: 32 losowe bajty w base64url (43 znaki). Inny kształt odrzucamy bez zapytania do bazy. */
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const LAST_USED_RESOLUTION_MS = 60 * 60 * 1000;

/**
 * Jedna odpowiedź na KAŻDĄ porażkę uwierzytelnienia tokenem (nieznany, odwołany, wygasły, konto nieaktywne, organizacja
 * niezweryfikowana, „wyloguj wszędzie”) - dodatek prosi wtedy o ponowne połączenie, a odpowiedź niczego nie zdradza.
 */
export const REPORT_TOKEN_INVALID = {
  statusCode: HttpStatus.UNAUTHORIZED,
  code: 'REPORT_TOKEN_INVALID',
  message: 'Połączenie z Unfooly wygasło. Połącz dodatek ponownie.',
};

export interface IssuedReportToken {
  token: string;
  expiresAt: Date;
}

export interface ReportTokenView {
  id: string;
  createdAt: Date;
  expiresAt: Date;
  lastUsedAt: Date | null;
}

/**
 * Tokeny dodatku „Zgłoś phishing” w Outlooku (D-285). Token pozwala WYŁĄCZNIE zgłosić wiadomość (ReportAddinTokenGuard chroni
 * tylko POST /threat-reports/addin, GET /threat-reports/addin/me i DELETE /threat-reports/addin/session) - nie jest sesją. Wydaje go zalogowany użytkownik dla siebie;
 * w bazie tylko SHA-256. Odczyt po hashu (zanim znamy organizację) wyłącznie przez runReportTokenLookup (wyjątek 11 w CLAUDE.md).
 */
@Injectable()
export class ReportAddinTokensService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  async issue(user: AuthenticatedUser, now: Date = new Date()): Promise<IssuedReportToken> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now.getTime() + REPORT_TOKEN_TTL_DAYS * DAY_MS);
    const issued = await this.tenantPrisma.runInOrgContext(user.organizationId, async (tx) => {
      // Blokada per użytkownik: równoległe wydania nie przekroczą limitu aktywnych tokenów.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`report-addin-token:${user.userId}`}))`;
      // 15-minutowy JWT nie może dać 90-dniowego tokenu po „wyloguj wszędzie”/resecie hasła: decyzja z BAZY (sessionsRevokedAt), nie
      // tylko z Redisa (ActiveOrganizationGuard przy awarii Redisa przepuszcza). Konto musi być aktywne.
      const account = await tx.user.findFirst({
        where: { id: user.userId, organizationId: user.organizationId },
        select: { status: true, sessionsRevokedAt: true },
      });
      if (
        !account ||
        account.status !== 'ACTIVE' ||
        user.issuedAtMs === undefined ||
        (account.sessionsRevokedAt && account.sessionsRevokedAt.getTime() >= user.issuedAtMs)
      ) {
        return false;
      }
      const base = { organizationId: user.organizationId, userId: user.userId };
      // Porządek: tokeny wygasłe i odwołane tej osoby nie są do niczego potrzebne.
      await tx.reportAddinToken.deleteMany({ where: { ...base, OR: [{ expiresAt: { lte: now } }, { revokedAt: { not: null } }] } });
      const active = await tx.reportAddinToken.findMany({ where: base, orderBy: { createdAt: 'desc' }, select: { id: true } });
      const excess = active.slice(MAX_ACTIVE_REPORT_TOKENS - 1).map((row) => row.id);
      if (excess.length > 0) {
        await tx.reportAddinToken.deleteMany({ where: { ...base, id: { in: excess } } });
      }
      // createdAt z zegara aplikacji (jak expiresAt): porównanie z sessionsRevokedAt i testy z zamrożonym zegarem.
      await tx.reportAddinToken.create({ data: { ...base, tokenHash: sha256Hex(token), createdAt: now, expiresAt }, select: { id: true } });
      return true;
    }, { maxWait: 10_000, timeout: 15_000 });
    if (!issued) {
      throw new UnauthorizedException(SESSION_REVOKED_ERROR);
    }
    return { token, expiresAt };
  }

  /** Aktywne połączenia dodatku WŁASNEGO konta (bez hashy). */
  async listOwn(user: AuthenticatedUser, now: Date = new Date()): Promise<ReportTokenView[]> {
    return this.tenantPrisma.runInOrgContext(user.organizationId, (tx) =>
      tx.reportAddinToken.findMany({
        where: { organizationId: user.organizationId, userId: user.userId, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, createdAt: true, expiresAt: true, lastUsedAt: true },
      }),
    );
  }

  /** Odłączenie jednego urządzenia - tylko WŁASNY token (cudzy albo nieznany = 404, bez rozróżnienia). */
  async revokeOwn(user: AuthenticatedUser, id: string, now: Date = new Date()): Promise<void> {
    const result = await this.tenantPrisma.runInOrgContext(user.organizationId, (tx) =>
      tx.reportAddinToken.updateMany({
        where: { id, organizationId: user.organizationId, userId: user.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    );
    if (result.count === 0) {
      throw new NotFoundException({ code: 'REPORT_TOKEN_NOT_FOUND', message: 'Nie znaleziono połączenia.' });
    }
  }

  /** ORG_ADMIN: odłączenie dodatku u WSZYSTKICH osób organizacji (np. incydent). Zwraca liczbę odwołanych tokenów. */
  async revokeOrganization(user: AuthenticatedUser, now: Date = new Date()): Promise<{ revoked: number }> {
    const result = await this.tenantPrisma.runInOrgContext(user.organizationId, (tx) =>
      tx.reportAddinToken.updateMany({ where: { organizationId: user.organizationId, revokedAt: null }, data: { revokedAt: now } }),
    );
    return { revoked: result.count };
  }

  /**
   * Uwierzytelnienie żądania dodatku. Każda porażka = ta sama odpowiedź 401 (REPORT_TOKEN_INVALID). Sprawdzamy: kształt,
   * token (odczyt po hashu - wyjątek 11), odwołanie i wygaśnięcie, a potem już w kontekście organizacji tokenu: organizacja
   * aktywna (zgłoszenia jak w panelu - nie przed weryfikacją domeny), konto aktywne, rola klienta (nie SUPER_ADMIN) i brak
   * „wyloguj wszędzie”/resetu hasła po wydaniu tokenu.
   */
  async authenticate(rawToken: string | undefined, now: Date = new Date()): Promise<AuthenticatedUser> {
    if (!rawToken || !TOKEN_FORMAT.test(rawToken)) {
      throw new UnauthorizedException(REPORT_TOKEN_INVALID);
    }
    const ref = await this.tenantPrisma.runReportTokenLookup(sha256Hex(rawToken));
    if (!ref || ref.revokedAt || ref.expiresAt.getTime() <= now.getTime()) {
      throw new UnauthorizedException(REPORT_TOKEN_INVALID);
    }
    const user = await this.tenantPrisma.runInOrgContext(ref.organizationId, async (tx) => {
      const organization = await tx.organization.findUnique({ where: { id: ref.organizationId }, select: { status: true } });
      if (organization?.status !== 'ACTIVE') {
        return null;
      }
      const account = await tx.user.findFirst({
        where: { id: ref.userId, organizationId: ref.organizationId },
        select: { id: true, email: true, role: true, status: true, sessionsRevokedAt: true },
      });
      if (
        !account ||
        account.status !== 'ACTIVE' ||
        account.role === Role.SUPER_ADMIN ||
        (account.sessionsRevokedAt && account.sessionsRevokedAt.getTime() >= ref.createdAt.getTime())
      ) {
        return null;
      }
      // Ponowne sprawdzenie w tej transakcji: token odwołany między odczytem po hashu a tym miejscem już nie przejdzie.
      const live = await tx.reportAddinToken.findFirst({
        where: { id: ref.id, organizationId: ref.organizationId, revokedAt: null, expiresAt: { gt: now } },
        select: { lastUsedAt: true },
      });
      if (!live) {
        return null;
      }
      // lastUsedAt najwyżej raz na godzinę (okienko dodatku pyta /me przy każdym otwarciu - bez zapisu przy każdym żądaniu).
      if (!live.lastUsedAt || now.getTime() - live.lastUsedAt.getTime() >= LAST_USED_RESOLUTION_MS) {
        await tx.reportAddinToken.updateMany({ where: { id: ref.id, organizationId: ref.organizationId }, data: { lastUsedAt: now } });
      }
      return account;
    });
    if (!user) {
      throw new UnauthorizedException(REPORT_TOKEN_INVALID);
    }
    return {
      userId: user.id,
      organizationId: ref.organizationId,
      role: user.role as Role,
      email: user.email,
      via: 'report-addin',
      reportTokenId: ref.id,
    };
  }

  /** „Rozłącz” w samym dodatku (np. na współdzielonym komputerze): token odwołuje SIEBIE, bez sesji panelu. Idempotentne. */
  async revokeSelf(user: AuthenticatedUser, now: Date = new Date()): Promise<void> {
    if (user.via !== 'report-addin' || !user.reportTokenId) {
      throw new UnauthorizedException(REPORT_TOKEN_INVALID);
    }
    const tokenId = user.reportTokenId;
    await this.tenantPrisma.runInOrgContext(user.organizationId, (tx) =>
      tx.reportAddinToken.updateMany({
        where: { id: tokenId, organizationId: user.organizationId, userId: user.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    );
  }
}
