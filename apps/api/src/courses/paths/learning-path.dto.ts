import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Trim } from '../../common/transforms/trim';
import { ASSIGNMENT_AUDIENCES, ASSIGNMENT_LIMITS, AssignmentAudience } from '../assignments/course-assignment.dto';

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const NO_CONTROL_CHARS = /^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/u;
export const PATH_LIMITS = { name: 120, description: 500, maxCourses: 20, maxPaths: 50 } as const;

export class LearningPathCourseDto {
  @IsString()
  @Matches(SAFE_ID, { message: 'Nieprawidłowy identyfikator.' })
  courseId!: string;

  @IsInt()
  @Min(1)
  @Max(365)
  dueInDays!: number;
}

/** Ścieżka szkoleń (D-235): nazwa, opis i kursy w kolejności z terminem „+N dni od przypisania”. */
export class SaveLearningPathDto {
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(PATH_LIMITS.name)
  @Matches(NO_CONTROL_CHARS, { message: 'Pole zawiera niedozwolone znaki.' })
  name!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(PATH_LIMITS.description)
  @Matches(NO_CONTROL_CHARS, { message: 'Pole zawiera niedozwolone znaki.' })
  description?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PATH_LIMITS.maxCourses)
  @ArrayUnique((item: LearningPathCourseDto) => item.courseId, { message: 'Kurs może być w ścieżce tylko raz.' })
  @ValidateNested({ each: true })
  @Type(() => LearningPathCourseDto)
  courses!: LearningPathCourseDto[];

  // Ścieżka NIS2 dla zarządu (D-241): true = ta ścieżka (poprzednia traci oznaczenie w tej samej transakcji), false = zdejmij oznaczenie,
  // undefined = bez zmian (przy tworzeniu: false).
  @IsOptional()
  @IsBoolean()
  isBoardPath?: boolean;
}

export class AssignLearningPathDto {
  @IsIn(ASSIGNMENT_AUDIENCES)
  audience!: AssignmentAudience;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ASSIGNMENT_LIMITS.maxDepartments)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(SAFE_ID, { each: true, message: 'Nieprawidłowy identyfikator.' })
  departmentIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ASSIGNMENT_LIMITS.maxListedUsers)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(SAFE_ID, { each: true, message: 'Nieprawidłowy identyfikator.' })
  userIds?: string[];
}

export interface LearningPathView {
  id: string;
  name: string;
  description: string | null;
  /** Ścieżka NIS2 dla zarządu (D-241) - najwyżej jedna w organizacji. */
  isBoardPath: boolean;
  courses: { courseId: string; title: string; durationMinutes: number; dueInDays: number }[];
  updatedAt: Date;
}

export interface AssignLearningPathResult {
  courses: number;
  people: number;
  created: number;
  updated: number;
  skippedCompleted: number;
  /** Certyfikaty ścieżki, które straciły ważność, bo ścieżka przyszła z nowym kursem (D-236). */
  invalidatedCertificates: number;
}
