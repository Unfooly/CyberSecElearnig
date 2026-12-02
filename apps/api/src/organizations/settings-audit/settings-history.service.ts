import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { SettingsAuditKind } from './settings-audit';

/** Wpisów na stronę „Historii zmian”. */
export const SETTINGS_HISTORY_PAGE_SIZE = 50;

export interface SettingsHistoryEntry {
  id: string;
  createdAt: string;
  /** Kopia e-maila administratora z chwili zmiany (zostaje po usunięciu jego konta). */
  actorEmail: string;
  kind: SettingsAuditKind;
  objectId: string | null;
  /**
   * Czego dotyczy wpis, w bieżącym brzmieniu: osoba (kierownictwo) - imię i nazwisko z BIEŻĄCYCH danych tej organizacji (usunięte konto =
   * null, dziennik nie trzyma kopii); ścieżka i dział - nazwa zapisana we wpisie. Reakcje i ustawienia organizacji - null (nazwę daje panel).
   */
  objectLabel: string | null;
  oldValue: Prisma.JsonValue;
  newValue: Prisma.JsonValue;
}

export interface SettingsHistoryPage {
  items: SettingsHistoryEntry[];
  /** Id ostatniego wpisu strony, gdy są starsze; null = koniec historii. */
  nextCursor: string | null;
}

const storedName = (value: Prisma.JsonValue): string | null =>
  value && typeof value === 'object' && !Array.isArray(value) && typeof value.name === 'string' ? value.name : null;

/**
 * „Historia zmian” ustawień organizacji (B-199, D-246): wszystkie rodzaje wpisów `organization_settings_audit`, najnowsze pierwsze, stronami
 * po 50 (kursor = id ostatniego wpisu). organizationId WYŁĄCZNIE z JWT; odczyt pod RLS organizacji z jawnym filtrem organizationId - także
 * kursora: id wpisu innej organizacji daje ten sam błąd 400 co nieistniejące.
 */
@Injectable()
export class SettingsHistoryService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  page(organizationId: string, cursor?: string): Promise<SettingsHistoryPage> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      let after: Prisma.OrganizationSettingsAuditWhereInput = {};
      if (cursor) {
        const anchor = await tx.organizationSettingsAudit.findFirst({ where: { id: cursor, organizationId }, select: { id: true, createdAt: true } });
        if (!anchor) throw new BadRequestException('Nieprawidłowy kursor historii.');
        after = { OR: [{ createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } }] };
      }
      const rows = await tx.organizationSettingsAudit.findMany({
        where: { organizationId, ...after },
        select: { id: true, createdAt: true, actorEmail: true, kind: true, objectId: true, oldValue: true, newValue: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: SETTINGS_HISTORY_PAGE_SIZE + 1,
      });
      const pageRows = rows.slice(0, SETTINGS_HISTORY_PAGE_SIZE);

      const personIds = [...new Set(pageRows.filter((row) => row.kind === 'MANAGEMENT_FLAG' && row.objectId).map((row) => row.objectId as string))];
      const people =
        personIds.length === 0
          ? []
          : await tx.user.findMany({ where: { organizationId, id: { in: personIds } }, select: { id: true, firstName: true, lastName: true, email: true } });
      const personLabel = new Map(
        people.map((person) => [person.id, [person.firstName, person.lastName].filter(Boolean).join(' ').trim() || person.email]),
      );

      return {
        items: pageRows.map((row) => ({
          id: row.id,
          createdAt: row.createdAt.toISOString(),
          actorEmail: row.actorEmail,
          kind: row.kind as SettingsAuditKind,
          objectId: row.objectId,
          objectLabel:
            row.kind === 'MANAGEMENT_FLAG'
              ? (row.objectId ? (personLabel.get(row.objectId) ?? null) : null)
              : (storedName(row.newValue) ?? storedName(row.oldValue)),
          oldValue: row.oldValue,
          newValue: row.newValue,
        })),
        nextCursor: rows.length > SETTINGS_HISTORY_PAGE_SIZE ? pageRows[pageRows.length - 1].id : null,
      };
    });
  }
}
