import { Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { Role } from '@cyberszkolo/shared';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { ReportAddinTokensService } from './report-addin-tokens.service';

/**
 * Połączenia dodatku „Zgłoś phishing” (D-285), zarządzane sesją panelu (JWT). Każdy zalogowany użytkownik organizacji wydaje,
 * widzi i odłącza WYŁĄCZNIE własne tokeny; ORG_ADMIN może odłączyć dodatek całej organizacji. Bez @AllowPendingOrganization -
 * przed weryfikacją domeny nie ma zgłoszeń. organizationId i id zawsze z JWT.
 */
@Controller('report-tokens')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.EMPLOYEE, Role.DEPARTMENT_MANAGER, Role.ORG_ADMIN)
export class ReportAddinTokensController {
  constructor(private readonly tokens: ReportAddinTokensService) {}

  /**
   * Wydanie tokenu dla okienka logowania dodatku. Surowy token jest w odpowiedzi JEDEN raz (w bazie tylko hash). Limit per IP
   * podniesiony jak na trasach dodatku (cała firma łączy dodatek zza jednego NAT po wdrożeniu przez admina); limit per osoba
   * daje tabela (najwyżej 5 aktywnych połączeń).
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  issue(@CurrentUser() user: AuthenticatedUser) {
    return this.tokens.issue(user);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.tokens.listOwn(user);
  }

  @Post('revoke-organization')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.ORG_ADMIN)
  revokeOrganization(@CurrentUser() user: AuthenticatedUser) {
    return this.tokens.revokeOrganization(user);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.tokens.revokeOwn(user, id);
  }
}
