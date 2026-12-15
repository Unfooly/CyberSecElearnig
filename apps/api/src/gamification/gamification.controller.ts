import { Body, Controller, Get, Headers, Put, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { SetPinnedAchievementsDto } from './dto/set-pinned-achievements.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { GamificationService } from './gamification.service';
import { LeaderboardQueryDto } from './dto/leaderboard-query.dto';
import { ActivityQueryDto } from './dto/activity-query.dto';
import { DepartmentLeaderboardQueryDto } from './dto/department-leaderboard.dto';

// Odczyty rankingu, ligi działów i serii (D-347): limit liczy się na adres IP, więc dzieli go całe biuro klienta, a jedno wejście na
// Ranking to odczyt rankingu i dwa odczyty ligi; ranking czytają też Moduły i Osiągnięcia. Domyślne 20/min blokowało to przy kilku osobach.
const RANKING_READ_THROTTLE = { default: { limit: 120, ttl: 60_000 } };

@Controller('gamification')
@UseGuards(JwtAuthGuard)
export class GamificationController {
  constructor(private readonly gamificationService: GamificationService) {}

  // Accept-Language (przekazany przez BFF): język nazw i opisów osiągnięć, jak język szkoleń (D-133) - po ustawieniu konta.
  @Get('badges')
  listBadges(@CurrentUser() user: AuthenticatedUser, @Headers('accept-language') acceptLanguage?: string) {
    return this.gamificationService.listBadgesWithUnlockStatus(user.organizationId, user.userId, acceptLanguage);
  }

  // Oś czasu „Działania” WŁASNEGO profilu (D-307): użytkownik i organizacja wyłącznie z JWT, stronicowanie kursorem.
  @Get('activity')
  listActivity(@CurrentUser() user: AuthenticatedUser, @Query() query: ActivityQueryDto, @Headers('accept-language') acceptLanguage?: string) {
    return this.gamificationService.listActivity(user.organizationId, user.userId, query.before, acceptLanguage);
  }

  @Get('leaderboard')
  @Throttle(RANKING_READ_THROTTLE)
  getLeaderboard(@CurrentUser() user: AuthenticatedUser, @Query() query: LeaderboardQueryDto, @Headers('accept-language') acceptLanguage?: string) {
    return this.gamificationService.getLeaderboard(user.organizationId, user.userId, query.scope ?? 'organization', acceptLanguage, {
      period: query.period,
      departmentId: query.departmentId,
    });
  }

  // Ranking działów (D-309): liga działów (D-240) dla pracownika, w kwartale albo za cały czas; organizacja i dział pytającego z JWT.
  @Get('departments')
  @Throttle(RANKING_READ_THROTTLE)
  getDepartmentLeaderboard(@CurrentUser() user: AuthenticatedUser, @Query() query: DepartmentLeaderboardQueryDto) {
    return this.gamificationService.getDepartmentLeaderboard(user.organizationId, user.userId, query.period ?? 'quarter');
  }

  // Licznik „dni nauki z rzędu” WŁASNEGO profilu (D-345): użytkownik i organizacja wyłącznie z JWT, bez parametrów; same liczby.
  @Get('streak')
  @Throttle(RANKING_READ_THROTTLE)
  getStreak(@CurrentUser() user: AuthenticatedUser) {
    return this.gamificationService.getLearningStreak(user.organizationId, user.userId);
  }

  // Przypięte osiągnięcia WŁASNEGO profilu (D-112): cała lista naraz, użytkownik i organizacja wyłącznie z JWT.
  @Put('pinned')
  setPinned(@CurrentUser() user: AuthenticatedUser, @Body() dto: SetPinnedAchievementsDto) {
    return this.gamificationService.setPinnedAchievements(user.organizationId, user.userId, dto.codes);
  }
}
