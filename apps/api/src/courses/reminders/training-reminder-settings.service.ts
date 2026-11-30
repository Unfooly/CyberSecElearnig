import { Injectable } from '@nestjs/common';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';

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

  async set(organizationId: string, remindersEnabled: boolean, changedByEmail: string): Promise<TrainingReminderSettingsDto> {
    const row = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.trainingReminderSettings.upsert({
        where: { organizationId },
        create: { organizationId, remindersEnabled, changedByEmail },
        update: { remindersEnabled, changedByEmail },
        select: { remindersEnabled: true },
      }),
    );
    return { remindersEnabled: row.remindersEnabled };
  }
}
