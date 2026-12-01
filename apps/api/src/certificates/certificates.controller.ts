import { Controller, Get, Header, Param, StreamableFile, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@cyberszkolo/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AllowPendingOrganization } from '../common/decorators/allow-pending-organization.decorator';
import { SkipSessionCheck } from '../common/decorators/skip-session-check.decorator';
import { SafeIdPipe } from '../common/pipes/safe-id.pipe';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CertificatesService } from './certificates.service';

/**
 * Certyfikaty ścieżek szkoleń (D-234, D-236): własne ścieżki z postępem, lista osób ścieżki (ORG_ADMIN) i PDF - właściciel zapisu albo
 * ORG_ADMIN jego organizacji. SUPER_ADMIN nie (operator platformy).
 */
@Controller('certificates')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CertificatesController {
  constructor(private readonly certificates: CertificatesService) {}

  @Get('my-paths')
  @Roles(Role.EMPLOYEE, Role.DEPARTMENT_MANAGER, Role.ORG_ADMIN)
  @Header('Cache-Control', 'private, no-store')
  myPaths(@CurrentUser() user: AuthenticatedUser) {
    return this.certificates.myPaths({ userId: user.userId, organizationId: user.organizationId, role: user.role });
  }

  @Get('paths/:pathId/people')
  @Roles(Role.ORG_ADMIN)
  @Header('Cache-Control', 'private, no-store')
  pathPeople(@CurrentUser() user: AuthenticatedUser, @Param('pathId', SafeIdPipe) pathId: string) {
    return this.certificates.pathPeople(user.organizationId, pathId);
  }

  @Get('enrollments/:enrollmentId/pdf')
  @Roles(Role.EMPLOYEE, Role.DEPARTMENT_MANAGER, Role.ORG_ADMIN)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'private, no-store')
  async pdf(@CurrentUser() user: AuthenticatedUser, @Param('enrollmentId', SafeIdPipe) enrollmentId: string): Promise<StreamableFile> {
    const certificate = await this.certificates.pdfForEnrollment(
      { userId: user.userId, organizationId: user.organizationId, role: user.role },
      enrollmentId,
    );
    return new StreamableFile(Buffer.from(certificate.bytes), {
      type: 'application/pdf',
      disposition: `attachment; filename="certyfikat-${certificate.number}.pdf"`,
    });
  }
}

/**
 * Publiczna weryfikacja certyfikatu po kodzie z wydruku (D-234) - BEZ JWT, wywołuje ją strona `/certyfikat/<kod>` (apps/web, po stronie
 * serwera; BFF przekazuje prawdziwy adres klienta). Kod ma 128 bitów, więc zgadywanie jest nierealne; limit chroni przed obciążeniem.
 * Odpowiedź: wyłącznie dane wydrukowane na certyfikacie; nieznany i niepoprawny kod - ten sam 404.
 */
@Controller('certificates/verify')
@AllowPendingOrganization()
@SkipSessionCheck()
export class CertificateVerificationController {
  constructor(private readonly certificates: CertificatesService) {}

  @Get(':code')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  verify(@Param('code') code: string) {
    return this.certificates.verify(code);
  }
}
