import { AssignmentSource, AssignmentStatus, CourseCategory } from '@prisma/client';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsISO8601, IsOptional, IsString, Matches, ValidateIf } from 'class-validator';

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

// maxListedUsers: lista identyfikatorów w ciele (limit ciała żądania 100 kB mieści ok. 3500 cuid); maxUsers: odbiorcy rozwiązani na serwerze.
export const ASSIGNMENT_LIMITS = { maxUsers: 5000, maxListedUsers: 2000, maxDepartments: 200, maxReminderCourses: 100 } as const;
// Termin musi mieć jawną strefę (Z albo przesunięcie) - bez niej serwer czytałby go w swojej strefie.
const WITH_ZONE = /(Z|[+-]\d{2}:\d{2})$/;
export const ASSIGNMENT_AUDIENCES = ['ALL', 'DEPARTMENTS', 'USERS'] as const;
export type AssignmentAudience = (typeof ASSIGNMENT_AUDIENCES)[number];

/** Przypisanie kursu przez ORG_ADMIN (D-232): komu (cała organizacja, działy albo wskazane osoby), termin i czy obowiązkowe. */
export class AssignCourseDto {
  @IsString()
  @Matches(SAFE_ID, { message: 'Nieprawidłowy identyfikator.' })
  courseId!: string;

  @IsIn(ASSIGNMENT_AUDIENCES)
  audience!: AssignmentAudience;

  // Wymagane dla audience = DEPARTMENTS (spójność typu i list sprawdza serwis; nadmiarowe listy => 400).
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ASSIGNMENT_LIMITS.maxDepartments)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(SAFE_ID, { each: true, message: 'Nieprawidłowy identyfikator.' })
  departmentIds?: string[];

  // Wymagane dla audience = USERS.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ASSIGNMENT_LIMITS.maxListedUsers)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(SAFE_ID, { each: true, message: 'Nieprawidłowy identyfikator.' })
  userIds?: string[];

  // Termin (ISO 8601 ze strefą; UI wysyła koniec wybranego dnia w strefie organizacji). Brak = bez terminu. Musi być w przyszłości.
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(WITH_ZONE, { message: 'Termin musi zawierać strefę czasową.' })
  dueDate?: string;

  @IsBoolean()
  mandatory!: boolean;
}

/** Zmiana terminu lub obowiązkowości jednego przypisania. `dueDate: null` usuwa termin. */
export class UpdateCourseAssignmentDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsISO8601({ strict: true })
  @Matches(WITH_ZONE, { message: 'Termin musi zawierać strefę czasową.' })
  dueDate?: string | null;

  @IsOptional()
  @IsBoolean()
  mandatory?: boolean;
}

/** Przełącznik przypomnień o terminach (D-233). */
export class UpdateReminderSettingsDto {
  @IsBoolean()
  remindersEnabled!: boolean;
}

/** Przypomnienie o zaległych szkoleniach wysyłane teraz (D-352); brak listy = wszystkie kursy. */
export class SendOverdueRemindersDto {
  // `null` też odrzucamy: nie może po cichu znaczyć „wszystkie kursy”.
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ASSIGNMENT_LIMITS.maxReminderCourses)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(SAFE_ID, { each: true, message: 'Nieprawidłowy identyfikator.' })
  courseIds?: string[];
}

export class ListCourseAssignmentsQueryDto {
  @IsString()
  @Matches(SAFE_ID, { message: 'Nieprawidłowy identyfikator.' })
  courseId!: string;
}

export interface AssignCourseResult {
  // Nowe przypisania.
  created: number;
  // Istniejące aktywne, nieukończone przypisania (np. kurs zaczęty samodzielnie): dostały termin i obowiązkowość, postęp bez zmian.
  updated: number;
  // Osoby, które ten kurs już ukończyły - bez zmian.
  skippedCompleted: number;
}

export interface CourseAssignmentOverviewDto {
  courseId: string;
  title: string;
  category: CourseCategory;
  durationMinutes: number;
  thumbnail: string | null;
  // Aktywne przypisania w organizacji (także samodzielne).
  assigned: number;
  mandatory: number;
  completed: number;
  inProgress: number;
  // Nieukończone z terminem w przeszłości (licznik z dueDate, niezależnie od statusu OVERDUE).
  overdue: number;
}

export interface CourseAssignmentRowDto {
  assignmentId: string;
  userId: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  departmentName: string | null;
  status: AssignmentStatus;
  mandatory: boolean;
  dueDate: Date | null;
  completedAt: Date | null;
  /** Źródło przypisania w postaci do pokazania (D-247): przy wyłączonych wynikach imiennych źródła automatyczne scalone w AUTOMATIC. */
  source: VisibleAssignmentSource | null;
}

/** Źródło pokazywane administratorowi: zapisane źródło albo AUTOMATIC (maskowanie źródeł z kliknięć, D-247). */
export type VisibleAssignmentSource = AssignmentSource | 'AUTOMATIC';

const AUTOMATIC_SOURCES: ReadonlySet<AssignmentSource> = new Set<AssignmentSource>(['AUTO_NEW_EMPLOYEES', 'AUTO_CLICK', 'PHISHING_CLICK']);

/**
 * Maskowanie źródła (decyzja właściciela 2026-12-03, D-247): przy WYŁĄCZONYCH imiennych wynikach symulacji źródła z kliknięć (reakcja na
 * kliknięcie, kurs po kliknięciu - z okresu, gdy wyniki były włączone) nie mogą wskazywać klikających. Scalamy wszystkie źródła
 * automatyczne (także „Nowi pracownicy”) w AUTOMATIC, więc z listy nie da się odróżnić klikających od nowych pracowników.
 */
export function visibleAssignmentSource(source: AssignmentSource | null, personalResultsEnabled: boolean): VisibleAssignmentSource | null {
  if (source === null) return null;
  return !personalResultsEnabled && AUTOMATIC_SOURCES.has(source) ? 'AUTOMATIC' : source;
}
