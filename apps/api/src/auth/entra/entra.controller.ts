import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@cyberszkolo/shared';
import { AllowPendingOrganization } from '../../common/decorators/allow-pending-organization.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SkipSessionCheck } from '../../common/decorators/skip-session-check.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { AuthenticatedUser } from '../interfaces/jwt-payload.interface';
import { EntraCallbackDto, UpdateSsoSettingsDto } from './entra.dto';
import { EntraSsoService } from './entra-sso.service';

// Jak logowanie hasłem (auth.controller.ts) - ochrona przed masowymi próbami.
const AUTH_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

/**
 * Logowanie kontem Microsoft (D-322) - trasy publiczne jak /auth/login: bez Bearer, więc organizacja PENDING jest odrzucana w
 * EntraSsoService (ta sama porażka), a nie przez ActiveOrganizationGuard.
 */
@Controller('auth/entra')
@AllowPendingOrganization()
@SkipSessionCheck()
export class EntraAuthController {
  constructor(private readonly sso: EntraSsoService) {}

  @Post('start')
  @HttpCode(HttpStatus.OK)
  @Throttle(AUTH_THROTTLE)
  start() {
    return this.sso.startLogin();
  }

  @Post('callback')
  @HttpCode(HttpStatus.OK)
  @Throttle(AUTH_THROTTLE)
  callback(@Body() dto: EntraCallbackDto) {
    return this.sso.completeLogin(dto);
  }
}

/**
 * Ustawienia logowania Microsoft organizacji (ORG_ADMIN). Celowo BEZ @AllowPendingOrganization: podłączenie wymaga zweryfikowanej domeny,
 * więc organizacja PENDING dostaje 403 od ActiveOrganizationGuard.
 */
@Controller('organization/sso')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ORG_ADMIN)
export class OrganizationSsoController {
  constructor(private readonly sso: EntraSsoService) {}

  @Get()
  status(@CurrentUser() user: AuthenticatedUser) {
    return this.sso.status(user.organizationId);
  }

  @Post('connect/start')
  @HttpCode(HttpStatus.OK)
  @Throttle(AUTH_THROTTLE)
  startConnect(@CurrentUser() user: AuthenticatedUser) {
    return this.sso.startConnect(user);
  }

  @Post('connect/callback')
  @HttpCode(HttpStatus.OK)
  @Throttle(AUTH_THROTTLE)
  completeConnect(@CurrentUser() user: AuthenticatedUser, @Body() dto: EntraCallbackDto) {
    return this.sso.completeConnect(user, dto);
  }

  @Patch()
  update(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateSsoSettingsDto) {
    return this.sso.setRequireSso(user, dto.requireSso);
  }

  @Delete()
  disconnect(@CurrentUser() user: AuthenticatedUser) {
    return this.sso.disconnect(user);
  }
}
