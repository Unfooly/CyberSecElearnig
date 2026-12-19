import { BadRequestException, Injectable } from '@nestjs/common';
import { canonicalTimeZone } from '../common/validators/iana-time-zone.validator';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { DomainVerificationService } from './domain-verification.service';
import { UpdateOrganizationSettingsDto } from './dto/update-organization-settings.dto';
import { recordSettingChange, SettingsAuditActor } from './settings-audit/settings-audit';

export const SELF_JOIN_REQUIRES_VERIFIED_DOMAIN = {
  code: 'DOMAIN_NOT_VERIFIED',
  message: 'Samodzielne dołączanie pracowników można włączyć dopiero po zweryfikowaniu domeny.',
};

export interface OrganizationOverview {
  id: string;
  name: string;
  status: 'PENDING_DOMAIN_VERIFICATION' | 'ACTIVE';
  selfJoinEnabled: boolean;
  // Ranking pracowników organizacji włączony (D-112).
  leaderboardEnabled: boolean;
  // Ocena maila przez AI w dodatku Outlooka (D-288).
  mailAnalysisAiEnabled: boolean;
  // Strefa czasowa organizacji (IANA) - wg niej UI formatuje daty.
  timezone: string;
  // Własne logo (D-358): skrót treści do adresu obrazka; null = brak logo (UI pokazuje inicjały).
  logo: { hash: string } | null;
  // Dane firmy z rejestracji (tylko do odczytu w ustawieniach); null dla organizacji sprzed modelu samoobsługowego.
  billing: {
    legalName: string;
    taxId: string;
    addressLine: string;
    postalCode: string;
    city: string;
    country: string;
  } | null;
  domain: {
    name: string;
    verified: boolean;
    verifiedAt: Date | null;
    lastCheckedAt: Date | null;
    // Dokładny rekord do wklejenia w DNS.
    txtRecord: { type: 'TXT'; host: string; value: string };
  } | null;
}

@Injectable()
export class OrganizationsService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  /** Stan organizacji + rekord DNS do weryfikacji. `organizationId` wyłącznie z JWT. */
  async getOverview(organizationId: string): Promise<OrganizationOverview> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const organization = await tx.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { id: true, name: true, status: true, selfJoinEnabled: true, leaderboardEnabled: true, mailAnalysisAiEnabled: true, timezone: true },
      });
      const domain = await tx.organizationDomain.findFirst({
        where: { organizationId },
        orderBy: { createdAt: 'asc' },
      });
      const billing = await tx.organizationBillingDetails.findUnique({
        where: { organizationId },
        select: { legalName: true, taxId: true, addressLine: true, postalCode: true, city: true, country: true },
      });
      const logo = await tx.organizationLogo.findUnique({ where: { organizationId }, select: { hash: true } });
      return {
        ...organization,
        logo,
        billing,
        domain: domain
          ? {
              name: domain.domain,
              verified: domain.verifiedAt !== null,
              verifiedAt: domain.verifiedAt,
              lastCheckedAt: domain.lastCheckedAt,
              txtRecord: DomainVerificationService.expectedRecord(domain.domain, domain.verificationToken),
            }
          : null,
      };
    });
  }

  /**
   * Zmiana ustawień organizacji. organizationId i aktor WYŁĄCZNIE z JWT. Zmiany nazwy wyświetlanej (D-358), samodzielnego dołączania,
   * rankingu i strefy czasowej trafiają do dziennika `organization_settings_audit` w tej samej transakcji (B-199, D-246).
   */
  async updateSettings(actor: SettingsAuditActor & { organizationId: string }, dto: UpdateOrganizationSettingsDto): Promise<OrganizationOverview> {
    const organizationId = actor.organizationId;
    await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Blokada wiersza organizacji: równoległe zapisy ustawień idą po kolei, więc pary „przed/po” w dzienniku są spójne. FOR NO KEY UPDATE
      // (jak zwykły UPDATE), nie FOR UPDATE: nie koliduje z FOR KEY SHARE, które trzymają na organizacji długie transakcje z kluczami obcymi
      // (import CSV, przypisanie ścieżki) - inaczej zmiana ustawień czekałaby na nie do przekroczenia czasu (500).
      const [before] = await tx.$queryRaw<{ name: string; selfJoinEnabled: boolean; leaderboardEnabled: boolean; mailAnalysisAiEnabled: boolean; timezone: string }[]>`
        SELECT "name", "selfJoinEnabled", "leaderboardEnabled", "mailAnalysisAiEnabled", "timezone" FROM "organizations" WHERE "id" = ${organizationId} FOR NO KEY UPDATE`;
      if (dto.selfJoinEnabled === true) {
        // Włączenie tylko przy zweryfikowanej domenie (status ACTIVE i wiersz z verifiedAt).
        const verified = await tx.organizationDomain.findFirst({
          where: { organizationId, verifiedAt: { not: null } },
          select: { id: true },
        });
        if (!verified) {
          throw new BadRequestException(SELF_JOIN_REQUIRES_VERIFIED_DOMAIN);
        }
      }
      // Jawny warunek na id organizacji z JWT (tabela organizations nie ma RLS).
      const after = await tx.organization.update({
        where: { id: organizationId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.selfJoinEnabled !== undefined ? { selfJoinEnabled: dto.selfJoinEnabled } : {}),
          ...(dto.leaderboardEnabled !== undefined ? { leaderboardEnabled: dto.leaderboardEnabled } : {}),
          ...(dto.mailAnalysisAiEnabled !== undefined ? { mailAnalysisAiEnabled: dto.mailAnalysisAiEnabled } : {}),
          // Nazwa kanoniczna (walidator już potwierdził, że strefa istnieje).
          ...(dto.timezone !== undefined ? { timezone: canonicalTimeZone(dto.timezone) ?? undefined } : {}),
        },
        select: { name: true, selfJoinEnabled: true, leaderboardEnabled: true, mailAnalysisAiEnabled: true, timezone: true },
      });
      if (before) {
        const auditActor = { userId: actor.userId, email: actor.email };
        // Nazwa wyświetlana (B-242, D-358): poprzednia i nowa nazwa zostają w historii do usunięcia organizacji.
        await recordSettingChange(tx, organizationId, auditActor, {
          kind: 'ORGANIZATION_NAME',
          oldValue: { name: before.name },
          newValue: { name: after.name },
        });
        await recordSettingChange(tx, organizationId, auditActor, {
          kind: 'SELF_JOIN',
          oldValue: { enabled: before.selfJoinEnabled },
          newValue: { enabled: after.selfJoinEnabled },
        });
        await recordSettingChange(tx, organizationId, auditActor, {
          kind: 'LEADERBOARD',
          oldValue: { enabled: before.leaderboardEnabled },
          newValue: { enabled: after.leaderboardEnabled },
        });
        await recordSettingChange(tx, organizationId, auditActor, {
          kind: 'MAIL_ANALYSIS_AI',
          oldValue: { enabled: before.mailAnalysisAiEnabled },
          newValue: { enabled: after.mailAnalysisAiEnabled },
        });
        await recordSettingChange(tx, organizationId, auditActor, {
          kind: 'TIMEZONE',
          oldValue: { timezone: before.timezone },
          newValue: { timezone: after.timezone },
        });
      }
    });
    return this.getOverview(organizationId);
  }
}
