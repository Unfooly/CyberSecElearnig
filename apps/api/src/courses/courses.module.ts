import { Module } from '@nestjs/common';
import { GamificationModule } from '../gamification/gamification.module';
import { CoursesService } from './courses.service';
import { CoursesController } from './courses.controller';
import { CourseAssignmentsController } from './assignments/course-assignments.controller';
import { CourseAssignmentsService } from './assignments/course-assignments.service';

@Module({
  imports: [GamificationModule],
  controllers: [CoursesController, CourseAssignmentsController],
  providers: [CoursesService, CourseAssignmentsService],
})
export class CoursesModule {}
