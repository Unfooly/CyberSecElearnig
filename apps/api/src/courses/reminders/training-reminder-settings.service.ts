import { Injectable } from '@nestjs/common';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { recordSettingChange, SettingsAuditActor } from '../../organizations/settings-audit/settings-audit';

export interface TrainingReminderSettingsDto {
  remindersEnabled: boolean;
}

/** Przełącznik przypomnień o terminach szkoleń (D-233). Brak wiersza = włączone. Pod RLS organizacji wywołującego. */
@Injectable()
export class TrainingReminderSettingsService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  async get(organizationId: string): Promise<TrainingReminderSettingsDto> {
    const row = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.trainingReminderSettings.findUnique({ where: { organizationId }, select: { remindersEnabled: true } }),
    );
    return { remindersEnabled: row?.remindersEnabled ?? true };
  }

  /** Zmiana przełącznika; organizationId i aktor wyłącznie z JWT. Zmiana trafia do dziennika ustawień w tej samej transakcji (B-199, D-246). */
  async set(actor: SettingsAuditActor & { organizationId: string }, remindersEnabled: boolean): Promise<TrainingReminderSettingsDto> {
    const organizationId = actor.organizationId;
    const row = await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Równoległe zapisy po kolei (wiersza może jeszcze nie być, więc blokada doradcza zamiast FOR UPDATE) - spójne pary „przed/po”.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reminder-settings:${organizationId}`}))`;
      const before = await tx.trainingReminderSettings.findUnique({ where: { organizationId }, select: { remindersEnabled: true } });
      const saved = await tx.trainingReminderSettings.upsert({
        where: { organizationId },
        create: { organizationId, remindersEnabled, changedByEmail: actor.email },
        update: { remindersEnabled, changedByEmail: actor.email },
        select: { remindersEnabled: true },
      });
      await recordSettingChange(
        tx,
        organizationId,
        { userId: actor.userId, email: actor.email },
        {
          kind: 'TRAINING_REMINDERS',
          // Brak wiersza = włączone (jak w get i w jobie).
          oldValue: { enabled: before?.remindersEnabled ?? true },
          newValue: { enabled: saved.remindersEnabled },
        },
      );
      return saved;
    });
    return { remindersEnabled: row.remindersEnabled };
  }
}
