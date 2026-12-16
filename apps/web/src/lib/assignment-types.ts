// Przypisywanie kursów przez administratora (D-232) - kształty odpowiedzi apps/api /course-assignments.

export type AssignmentAudience = 'ALL' | 'DEPARTMENTS' | 'USERS';
export type AssignmentStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE';

export interface CourseAssignmentOverview {
  courseId: string;
  title: string;
  category: string;
  durationMinutes: number;
  thumbnail: string | null;
  assigned: number;
  mandatory: number;
  completed: number;
  inProgress: number;
  overdue: number;
}

export interface CourseAssignmentRow {
  assignmentId: string;
  userId: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  departmentName: string | null;
  status: AssignmentStatus;
  mandatory: boolean;
  dueDate: string | null;
  completedAt: string | null;
  /** Źródło przypisania (D-247); null = sprzed zapisywania źródła. AUTOMATIC = źródła automatyczne scalone przy wyłączonych wynikach imiennych. */
  source: AssignmentSource | null;
}

export type AssignmentSource = 'SELF' | 'ADMIN' | 'PATH' | 'AUTO_NEW_EMPLOYEES' | 'AUTO_CLICK' | 'PHISHING_CLICK' | 'AUTOMATIC';

/** Etykiety źródła w kolejności filtra; brak źródła = „Brak danych”. */
export const ASSIGNMENT_SOURCE_LABEL: Record<AssignmentSource, string> = {
  ADMIN: 'Administrator',
  PATH: 'Ścieżka',
  SELF: 'Samodzielnie',
  AUTOMATIC: 'Automatycznie',
  AUTO_NEW_EMPLOYEES: 'Reakcja: nowi pracownicy',
  AUTO_CLICK: 'Reakcja: kliknięcie',
  PHISHING_CLICK: 'Kurs po kliknięciu',
};
export const NO_SOURCE_LABEL = 'Brak danych';

/** Klucz filtra: źródło albo NONE (przypisania sprzed zapisywania źródła). */
export const sourceKey = (row: CourseAssignmentRow): AssignmentSource | 'NONE' =>
  row.source && row.source in ASSIGNMENT_SOURCE_LABEL ? row.source : 'NONE';
export const sourceLabel = (key: AssignmentSource | 'NONE'): string => (key === 'NONE' ? NO_SOURCE_LABEL : ASSIGNMENT_SOURCE_LABEL[key]);

export interface AssignCourseResult {
  created: number;
  updated: number;
  skippedCompleted: number;
}

/** Wynik zlecenia przypomnień o zaległych szkoleniach - POST /course-assignments/reminders (D-352). */
export interface ManualReminderResult {
  recipients: number;
  alreadyToday: number;
  unreachable: number;
}

/** Ścieżka szkoleń (D-235). */
export interface LearningPath {
  id: string;
  name: string;
  description: string | null;
  /** Ścieżka NIS2 dla zarządu (D-241) - najwyżej jedna w organizacji. */
  isBoardPath: boolean;
  courses: { courseId: string; title: string; durationMinutes: number; dueInDays: number }[];
  updatedAt: string;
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

/** Ścieżka pracownika z postępem - GET /certificates/my-paths (D-236). */
export interface MyLearningPath {
  enrollmentId: string;
  pathName: string;
  completed: number;
  total: number;
  courses: { title: string; durationMinutes: number; completed: boolean }[];
  certificateReady: boolean;
}

/** Osoba ze ścieżką - GET /certificates/paths/:id/people (ORG_ADMIN, D-236). */
export interface LearningPathPerson {
  enrollmentId: string;
  name: string;
  email: string;
  completed: number;
  total: number;
  certificateReady: boolean;
}

/** Wartość pola <input type="date"> (YYYY-MM-DD) => ostatnia chwila tego dnia (23:59:59.999) w strefie organizacji (ISO) albo null. */
export function endOfDayIso(date: string, toIso: (local: string) => string | null): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const minute = toIso(`${date}T23:59`);
  return minute ? new Date(new Date(minute).getTime() + 59_999).toISOString() : null;
}

/** Najdalszy termin w polu daty: serwer przyjmuje do 2 lat naprzód (z zapasem na strefę - 730 dni). */
export const MAX_DUE_DAYS = 730;
