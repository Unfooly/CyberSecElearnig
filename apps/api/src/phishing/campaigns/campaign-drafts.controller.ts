import { Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, Post, Put, UseGuards } from '@nestjs/common';
import { Role } from '@cyberszkolo/shared';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { SafeIdPipe } from '../../common/pipes/safe-id.pipe';
import { SaveCampaignDraftDto } from '../dto/campaign.dto';
import { CampaignDraftsService } from './campaign-drafts.service';

// Szkice kampanii (D-357): wyłącznie ORG_ADMIN, jak kampanie. Bez @AllowPendingOrganization - organizacja niezweryfikowana dostaje 403.
// organizationId zawsze z JWT - nigdy z żądania. Szkic nic nie wysyła; uruchomienie to nadal POST /phishing/campaigns.
@Controller('phishing/campaign-drafts')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ORG_ADMIN)
export class CampaignDraftsController {
  constructor(private readonly drafts: CampaignDraftsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.drafts.list(user.organizationId);
  }

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: SaveCampaignDraftDto) {
    return this.drafts.create(user.organizationId, dto);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string) {
    return this.drafts.get(user.organizationId, id);
  }

  @Put(':id')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  update(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string, @Body() dto: SaveCampaignDraftDto) {
    return this.drafts.update(user.organizationId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string): Promise<void> {
    await this.drafts.remove(user.organizationId, id);
  }
}
