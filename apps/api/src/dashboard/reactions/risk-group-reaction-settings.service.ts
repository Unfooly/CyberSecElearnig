import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, RiskGroupReactionGroup } from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { loadReactionGates } from './reaction-gates';
import {
  auditValue,
  CLICK_GROUPS,
  needsTarget,
  REACTION_AUDIT_KIND,
  REACTION_COURSE_DUE_DAYS,
  REACTION_GROUPS,
  REACTION_HISTORY_LIMIT,
  ReactionSetting,
  reactionTarget,
  settingChanged,
} from './risk-group-reactions';
import { RiskGroupReactionHistoryEntry, RiskGroupReactionsDto, SetRiskGroupReactionsDto } from './risk-group-reactions.dto';

const GROUP_NAME: Record<RiskGroupReactionGroup, string> = {
  FIRST_CLICK: 'Pierwsze kliknięcie',
  REPEAT_CLICK: 'Powtórne kliknięcie',
  OVERDUE_TRAINING: 'Zaległe szkolenia',
  NEW_EMPLOYEES: 'Nowi pracownicy',
};

/**
 * Ustawienia automatycznych reakcji na grupy ryzyka (D-244). organizationId i aktor WYŁĄCZNIE z JWT; wszystko pod RLS organizacji
 * (`runInOrgContext`) z jawnym filtrem organizationId. Kurs - z katalogu (jak przypisanie przez administratora), ścieżka - tylko tej
 * organizacji: obca i nieistniejąca dają ten sam błąd 400 (bez ujawniania, co istnieje gdzie indziej). Każda zmiana - wpis w dzienniku
 * `organization_settings_audit` w tej samej transakcji.
 */
@Injectable()
export class RiskGroupReactionSettingsService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  get(organizationId: string): Promise<RiskGroupReactionsDto> {
    return this.tenantPrisma.runInOrgContext(organizationId, (tx) => this.read(tx, organizationId));
  }

  set(user: AuthenticatedUser, dto: SetRiskGroupReactionsDto): Promise<RiskGroupReactionsDto> {
    const organizationId = user.organizationId;
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Zapisy ustawień organizacji po kolei (krótko, z czekaniem): dwa równoległe zapisy nie wywrócą się na unikalności (organizacja, grupa)
      // i dziennik ma spójne pary „przed/po”.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`risk-reactions:${organizationId}`}))`;
      const existing = await tx.riskGroupReactionSetting.findMany({
        where: { organizationId },
        select: { group: true, enabled: true, courseId: true, pathId: true },
      });
      const before = new Map(existing.map((row) => [row.group, row]));
      // Decyzja właściciela 2026-12-02: reakcje na kliknięcia tylko przy włączonych imiennych wynikach symulacji (fail-closed). Wyłączyć
      // reakcję można zawsze; włączyć (także zmienić kurs włączonej) - tylko przy włączonej fladze.
      const gates = await loadReactionGates(tx, organizationId, { lock: true });

      const planned: { before: ReactionSetting | null; after: ReactionSetting }[] = [];
      for (const item of dto.items) {
        if (item.enabled && CLICK_GROUPS.has(item.group) && !gates.personalResultsEnabled) {
          throw new BadRequestException(
            `Reakcja „${GROUP_NAME[item.group]}” działa tylko przy włączonych imiennych wynikach symulacji - włącz je w Ustawieniach.`,
          );
        }
        const old = before.get(item.group) ?? null;
        const after: ReactionSetting = {
          group: item.group,
          enabled: item.enabled,
          courseId: item.courseId === undefined ? (old?.courseId ?? null) : item.courseId,
          pathId: item.pathId === undefined ? (old?.pathId ?? null) : item.pathId,
        };
        await this.validate(tx, organizationId, after);
        planned.push({ before: old, after });
      }

      for (const { before: old, after } of planned) {
        if (!settingChanged(old, after)) continue;
        const data = { enabled: after.enabled, courseId: after.courseId, pathId: after.pathId, changedByEmail: user.email };
        await tx.riskGroupReactionSetting.upsert({
          where: { organizationId_group: { organizationId, group: after.group } },
          create: { organizationId, group: after.group, ...data },
          update: data,
        });
        await tx.organizationSettingsAudit.create({
          data: {
            organizationId,
            actorUserId: user.userId,
            actorEmail: user.email,
            kind: REACTION_AUDIT_KIND,
            objectId: after.group,
            oldValue: auditValue(old) ?? Prisma.DbNull,
            newValue: auditValue(after) ?? Prisma.DbNull,
          },
        });
      }
      return this.read(tx, organizationId);
    });
  }

  /** Ostatnie zmiany reakcji (kto, kiedy, co) - dziennik organizacji, najnowsze pierwsze. */
  async history(organizationId: string): Promise<RiskGroupReactionHistoryEntry[]> {
    const rows = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.organizationSettingsAudit.findMany({
        where: { organizationId, kind: REACTION_AUDIT_KIND },
        select: { id: true, actorEmail: true, objectId: true, oldValue: true, newValue: true, createdAt: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: REACTION_HISTORY_LIMIT,
      }),
    );
    return rows.map((row) => ({
      id: row.id,
      actorEmail: row.actorEmail,
      group: row.objectId,
      oldValue: row.oldValue,
      newValue: row.newValue,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  private async validate(tx: Prisma.TransactionClient, organizationId: string, setting: ReactionSetting): Promise<void> {
    const target = reactionTarget(setting.group);
    const name = GROUP_NAME[setting.group];
    if (setting.courseId && target !== 'COURSE') throw new BadRequestException(`Reakcja „${name}” nie przypisuje kursu.`);
    if (setting.pathId && target !== 'PATH') throw new BadRequestException(`Reakcja „${name}” nie przypisuje ścieżki.`);
    if (setting.enabled && target === 'COURSE' && !setting.courseId) throw new BadRequestException(`Wybierz kurs dla reakcji „${name}”.`);
    if (setting.enabled && target === 'PATH' && !setting.pathId) throw new BadRequestException(`Wybierz ścieżkę dla reakcji „${name}”.`);
    if (setting.courseId) {
      const course = await tx.course.findUnique({ where: { id: setting.courseId }, select: { id: true } });
      if (!course) throw new BadRequestException('Nieznany kurs.');
    }
    if (setting.pathId) {
      // Ścieżka tylko z organizacji z JWT (filtr + RLS); obca = nieistniejąca. Pusta ścieżka nic by nie przypisała.
      const path = await tx.learningPath.findFirst({
        where: { organizationId, id: setting.pathId },
        select: { _count: { select: { courses: true } } },
      });
      if (!path) throw new BadRequestException('Nieznana ścieżka.');
      if (setting.enabled && path._count.courses === 0) throw new BadRequestException('Ścieżka nie ma kursów - dodaj kursy przed włączeniem reakcji.');
    }
  }

  private async read(tx: Prisma.TransactionClient, organizationId: string): Promise<RiskGroupReactionsDto> {
    const gates = await loadReactionGates(tx, organizationId);
    const [rows, courses, paths] = await Promise.all([
      tx.riskGroupReactionSetting.findMany({
        where: { organizationId },
        select: { group: true, enabled: true, courseId: true, pathId: true, updatedAt: true },
      }),
      tx.course.findMany({ orderBy: [{ title: 'asc' }, { id: 'asc' }], select: { id: true, title: true, durationMinutes: true } }),
      tx.learningPath.findMany({
        where: { organizationId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, _count: { select: { courses: true } } },
      }),
    ]);
    const byGroup = new Map(rows.map((row) => [row.group, row]));
    return {
      groups: REACTION_GROUPS.map((group) => {
        const row = byGroup.get(group);
        const setting: ReactionSetting = { group, enabled: row?.enabled ?? false, courseId: row?.courseId ?? null, pathId: row?.pathId ?? null };
        return { ...setting, needsTarget: needsTarget(setting), updatedAt: row ? row.updatedAt.toISOString() : null };
      }),
      courses,
      paths: paths.map((path) => ({ id: path.id, name: path.name, courses: path._count.courses })),
      courseDueDays: REACTION_COURSE_DUE_DAYS,
      personalResultsEnabled: gates.personalResultsEnabled,
      remindersEnabled: gates.remindersEnabled,
    };
  }
}
