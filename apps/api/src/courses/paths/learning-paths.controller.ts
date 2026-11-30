import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@cyberszkolo/shared';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SafeIdPipe } from '../../common/pipes/safe-id.pipe';
import { UserThrottlerGuard } from '../../common/guards/user-throttler.guard';
import { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { AssignLearningPathDto, SaveLearningPathDto } from './learning-path.dto';
import { LearningPathsService } from './learning-paths.service';

// Ścieżki szkoleń (D-235): wyłącznie ORG_ADMIN, jak przypisania kursów (D-232).
@Controller('learning-paths')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ORG_ADMIN)
export class LearningPathsController {
  constructor(private readonly paths: LearningPathsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.paths.list(user.organizationId);
  }

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: SaveLearningPathDto) {
    return this.paths.create(user.organizationId, dto);
  }

  @Put(':id')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  update(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string, @Body() dto: SaveLearningPathDto) {
    return this.paths.update(user.organizationId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string) {
    return this.paths.remove(user.organizationId, id);
  }

  // Jedno żądanie może utworzyć do 20 × 5000 przypisań - limit na UŻYTKOWNIKA (nie tylko na adres) 3/min; równoległe przypisania tej samej
  // organizacji i tak dostają 409 (lockOrganizationAssignments).
  @Post(':id/assign')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @UseGuards(UserThrottlerGuard)
  assign(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string, @Body() dto: AssignLearningPathDto) {
    return this.paths.assign(user.organizationId, id, dto);
  }
}
