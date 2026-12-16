import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@cyberszkolo/shared';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SafeIdPipe } from '../../common/pipes/safe-id.pipe';
import { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { TrainingReminderSettingsService } from '../reminders/training-reminder-settings.service';
import { CourseAssignmentsService } from './course-assignments.service';
import { ManualOverdueRemindersService } from '../reminders/manual-overdue-reminders.service';
import { AssignCourseDto, ListCourseAssignmentsQueryDto, SendOverdueRemindersDto, UpdateCourseAssignmentDto, UpdateReminderSettingsDto } from './course-assignment.dto';

// Przypisywanie kursów (D-232): wyłącznie ORG_ADMIN. DEPARTMENT_MANAGER nie ma jeszcze zawężenia do swojego działu (jak lista pracowników),
// SUPER_ADMIN to operator platformy, nie administrator klienta.
@Controller('course-assignments')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ORG_ADMIN)
export class CourseAssignmentsController {
  constructor(
    private readonly assignments: CourseAssignmentsService,
    private readonly settings: TrainingReminderSettingsService,
    private readonly manualReminders: ManualOverdueRemindersService,
  ) {}

  @Get('courses')
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.assignments.overview(user.organizationId);
  }

  // Przypomnienia o terminach (D-233): odczyt i zmiana przełącznika organizacji.
  @Get('settings')
  reminderSettings(@CurrentUser() user: AuthenticatedUser) {
    return this.settings.get(user.organizationId);
  }

  @Put('settings')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  updateReminderSettings(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateReminderSettingsDto) {
    return this.settings.set(user, dto.remindersEnabled);
  }

  // Przypomnienie o zaległych szkoleniach na żądanie (D-352): zlecenie wysyłki w tle, najwyżej jeden mail dziennie na osobę.
  @Post('reminders')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  sendReminders(@CurrentUser() user: AuthenticatedUser, @Body() dto: SendOverdueRemindersDto) {
    return this.manualReminders.request(user.organizationId, dto.courseIds);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListCourseAssignmentsQueryDto) {
    return this.assignments.listForCourse(user.organizationId, query.courseId);
  }

  // Jedno żądanie może utworzyć tysiące wierszy - limit ostrzejszy niż globalny.
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  assign(@CurrentUser() user: AuthenticatedUser, @Body() dto: AssignCourseDto) {
    return this.assignments.assign(user.organizationId, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string, @Body() dto: UpdateCourseAssignmentDto) {
    return this.assignments.update(user.organizationId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  withdraw(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string) {
    return this.assignments.withdraw(user.organizationId, id);
  }
}
