import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@cyberszkolo/shared';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SafeIdPipe } from '../../common/pipes/safe-id.pipe';
import { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { CourseAssignmentsService } from './course-assignments.service';
import { AssignCourseDto, ListCourseAssignmentsQueryDto, UpdateCourseAssignmentDto } from './course-assignment.dto';

// Przypisywanie kursów (D-232): wyłącznie ORG_ADMIN. DEPARTMENT_MANAGER nie ma jeszcze zawężenia do swojego działu (jak lista pracowników),
// SUPER_ADMIN to operator platformy, nie administrator klienta.
@Controller('course-assignments')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ORG_ADMIN)
export class CourseAssignmentsController {
  constructor(private readonly assignments: CourseAssignmentsService) {}

  @Get('courses')
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.assignments.overview(user.organizationId);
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
