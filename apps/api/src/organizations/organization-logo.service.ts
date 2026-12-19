import { Injectable } from '@nestjs/common';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { processLogoUpload } from './organization-logo';
import { recordSettingChange, SettingsAuditActor } from './settings-audit/settings-audit';

/**
 * Logo organizacji (B-242, D-358): wgranie, usunięcie i odczyt. `organizationId` i aktor WYŁĄCZNIE z JWT; wszystko pod RLS własnej
 * organizacji (`runInOrgContext`), bez żadnego bypassu. Zmiana trafia do „Historii zmian” w tej samej transakcji - we wpisie jest
 * tylko skrót treści (czy logo jest i czy to inny plik), nigdy sam obraz.
 */
@Injectable()
export class OrganizationLogoService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  async upload(actor: SettingsAuditActor & { organizationId: string }, file: { buffer: Buffer; size: number } | undefined): Promise<{ hash: string }> {
    // Dekodowanie i skalowanie poza transakcją - nie trzymamy połączenia z bazą na czas pracy CPU.
    const image = await processLogoUpload(file);
    const organizationId = actor.organizationId;
    await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Blokada wiersza organizacji jak w zmianie ustawień: równoległe wgrania idą po kolei, więc pary „przed/po” w dzienniku są spójne.
      await tx.$queryRaw`SELECT 1 FROM "organizations" WHERE "id" = ${organizationId} FOR NO KEY UPDATE`;
      const before = await tx.organizationLogo.findUnique({ where: { organizationId }, select: { hash: true } });
      await tx.organizationLogo.upsert({
        where: { organizationId },
        create: { organizationId, mimeType: image.mimeType, bytes: image.bytes, hash: image.hash },
        update: { mimeType: image.mimeType, bytes: image.bytes, hash: image.hash },
      });
      await recordSettingChange(tx, organizationId, { userId: actor.userId, email: actor.email }, {
        kind: 'ORGANIZATION_LOGO',
        oldValue: { logo: before?.hash ?? null },
        newValue: { logo: image.hash },
      });
    });
    return { hash: image.hash };
  }

  /** Usunięcie logo: organizacja wraca do inicjałów. Brak logo = nic się nie dzieje (bez wpisu w historii). */
  async remove(actor: SettingsAuditActor & { organizationId: string }): Promise<void> {
    const organizationId = actor.organizationId;
    await this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "organizations" WHERE "id" = ${organizationId} FOR NO KEY UPDATE`;
      const before = await tx.organizationLogo.findUnique({ where: { organizationId }, select: { hash: true } });
      if (!before) return;
      await tx.organizationLogo.deleteMany({ where: { organizationId } });
      await recordSettingChange(tx, organizationId, { userId: actor.userId, email: actor.email }, {
        kind: 'ORGANIZATION_LOGO',
        oldValue: { logo: before.hash },
        newValue: { logo: null },
      });
    });
  }

  async get(organizationId: string): Promise<{ bytes: Buffer; mimeType: string; hash: string } | null> {
    const logo = await this.tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.organizationLogo.findUnique({ where: { organizationId }, select: { bytes: true, mimeType: true, hash: true } }),
    );
    return logo ? { bytes: Buffer.from(logo.bytes), mimeType: logo.mimeType, hash: logo.hash } : null;
  }
}
