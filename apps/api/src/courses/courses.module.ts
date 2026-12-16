import { Module } from '@nestjs/common';
import { GamificationModule } from '../gamification/gamification.module';
import { CoursesService } from './courses.service';
import { CoursesController } from './courses.controller';
import { CourseAssignmentsController } from './assignments/course-assignments.controller';
import { CourseAssignmentsService } from './assignments/course-assignments.service';
import { EmailModule } from '../email/email.module';
import { JobsModule } from '../jobs/jobs.module';
import { TrainingRemindersService } from './reminders/training-reminders.service';
import { TrainingReminderSettingsService } from './reminders/training-reminder-settings.service';
import { ManualOverdueRemindersService } from './reminders/manual-overdue-reminders.service';
import { LearningPathsController } from './paths/learning-paths.controller';
import { LearningPathsService } from './paths/learning-paths.service';

@Module({
  imports: [GamificationModule, EmailModule, JobsModule],
  controllers: [CoursesController, CourseAssignmentsController, LearningPathsController],
  providers: [CoursesService, CourseAssignmentsService, TrainingRemindersService, TrainingReminderSettingsService, ManualOverdueRemindersService, LearningPathsService],
})
export class CoursesModule {}
