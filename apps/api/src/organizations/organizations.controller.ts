import { Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, NotFoundException, Patch, Post, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { MAX_LOGO_UPLOAD_BYTES } from './organization-logo';
import { OrganizationLogoService } from './organization-logo.service';
import { Role } from '@cyberszkolo/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { AllowPendingOrganization } from '../common/decorators/allow-pending-organization.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { DomainVerificationService } from './domain-verification.service';
import { UpdateOrganizationSettingsDto } from './dto/update-organization-settings.dto';
import { OrganizationsService } from './organizations.service';
import { SafeIdPipe } from '../common/pipes/safe-id.pipe';
import { SettingsHistoryService } from './settings-audit/settings-history.service';

// Ekran weryfikacji domeny i ustawienia: JEDYNE trasy dostępne dla organizacji
// w stanie PENDING_DOMAIN_VERIFICATION (patrz ActiveOrganizationGuard).
@Controller('organization')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ORG_ADMIN)
@AllowPendingOrganization()
export class OrganizationsController {
  constructor(
    private readonly organizationsService: OrganizationsService,
    private readonly domainVerification: DomainVerificationService,
    private readonly settingsHistory: SettingsHistoryService,
    private readonly logo: OrganizationLogoService,
  ) {}

  @Get('me')
  getOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.getOverview(user.organizationId);
  }

  // "Sprawdź teraz": zapytanie DNS - ciasny limit na IP (poza cooldownem per organizacja).
  @Post('domain/check')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  checkDomain(@CurrentUser() user: AuthenticatedUser) {
    return this.domainVerification.check(user.organizationId);
  }

  @Patch('settings')
  updateSettings(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateOrganizationSettingsDto) {
    return this.organizationsService.updateSettings(user, dto);
  }

  // Własne logo organizacji (B-242, D-358). Limit rozmiaru egzekwuje Multer PRZED wczytaniem treści; żadnych pól tekstowych
  // (`fields: 0`) i najwyżej 2 części multipart. Throttle, bo każde żądanie to dekodowanie i przeskalowanie obrazu (koszt CPU).
  // Dostępne także dla organizacji PENDING (jak reszta tego kontrolera): logo to część profilu firmy, niczego nie odblokowuje.
  @Post('logo')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_LOGO_UPLOAD_BYTES, files: 1, fields: 0, parts: 2 } }))
  uploadLogo(@CurrentUser() user: AuthenticatedUser, @UploadedFile() file?: Express.Multer.File) {
    return this.logo.upload(user, file);
  }

  @Delete('logo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async deleteLogo(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    await this.logo.remove(user);
  }

  // Obraz logo WŁASNEJ organizacji (organizationId wyłącznie z tokenu - nie ma parametru, którym dałoby się wskazać cudzą).
  @Get('logo')
  @Header('Cache-Control', 'private, max-age=300')
  async getLogo(@CurrentUser() user: AuthenticatedUser, @Res() res: Response): Promise<void> {
    const image = await this.logo.get(user.organizationId);
    if (!image) {
      throw new NotFoundException('Organizacja nie ma logo.');
    }
    res.setHeader('Content-Type', image.mimeType);
    res.setHeader('ETag', `"${image.hash}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(image.bytes);
  }

  // „Historia zmian” ustawień (B-199, D-246): dziennik organizacji z JWT, stronami; e-mail administratora w odpowiedzi - bez cache (BFF).
  @Get('settings/history')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  getSettingsHistory(@CurrentUser() user: AuthenticatedUser, @Query('cursor', new SafeIdPipe({ optional: true })) cursor?: string) {
    return this.settingsHistory.page(user.organizationId, cursor);
  }
}
