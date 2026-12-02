// Ręcznie odwzorowane DTO z apps/api/src/dashboard/dto/ - ten sam,
// udokumentowany dług techniczny co przy kursach/użytkownikach.
import type { SimulationDifficulty } from './simulation-difficulty';

export type ComplianceStatus = 'COMPLIANT' | 'OVERDUE' | 'IN_PROGRESS' | 'NO_ASSIGNMENTS';

// GET /dashboard/departments - ukończenie szkoleń obowiązkowych per dział (dziś: tylko lista działów do filtra statusu pracowników).
export interface DepartmentRow {
  departmentId: string | null;
  departmentName: string;
  completionRate: number | null;
  mandatoryTotal: number;
  mandatoryCompleted: number;
}

export interface TrendPoint {
  // 'YYYY-MM' (UTC)
  month: string;
  completionRate: number | null;
  mandatoryTotal: number;
  mandatoryCompleted: number;
}

// Wskaźnik ryzyka ludzkiego (D-228, apps/api/src/dashboard/dto/risk-overview.dto.ts).
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type RiskDriverCode = 'OVERDUE' | 'INCOMPLETE' | 'CLICKS' | 'SUBMITS' | 'LOW_REPORTING';
export interface RiskDriver {
  code: RiskDriverCode;
  value: number;
}
export interface RiskScoreFields {
  people: number;
  score: number | null;
  level: RiskLevel | null;
  trainingScore: number | null;
  phishingScore: number | null;
  drivers: RiskDriver[];
  // D-238: liczby do tabeli działów i składowej „Zgłaszanie” (null - brak danych albo poniżej progu). Opcjonalne - starsze API ich nie zwraca.
  completionRate?: number | null;
  clickRate?: number | null;
  reportRate?: number | null;
}
export interface RiskRow extends RiskScoreFields {
  kind: 'DEPARTMENT' | 'NO_DEPARTMENT' | 'OTHER';
  departmentId: string | null;
  name: string;
  // D-242: trudność symulacji działu; null dla „Bez działu” i „Pozostałe działy”. Opcjonalne - starsze API jej nie zwraca.
  simulationDifficulty?: SimulationDifficulty | null;
}
// D-230: osoba w rankingu ryzyka (tylko przy włączonych wynikach osobowych).
export interface RiskPerson {
  userId: string;
  name: string | null;
  // Tylko gdy brak imienia i nazwiska (minimalizacja danych).
  email: string | null;
  departmentName: string | null;
  score: number | null;
  level: RiskLevel | null;
  trainingScore: number | null;
  phishingScore: number | null;
  drivers: RiskDriver[];
  simulations: { delivered: number; clicked: number; submitted: number; reported: number };
}
export interface RiskPeople {
  people: RiskPerson[];
  totalScored: number;
  limit: number;
  phishingWindowDays: number;
}
export interface RiskHistoryPoint {
  // 'YYYY-MM-DD' (UTC)
  day: string;
  score: number | null;
  trainingScore: number | null;
  phishingScore: number | null;
}
export interface RiskOverview {
  organization: RiskScoreFields;
  departments: RiskRow[];
  recommendations: { departmentName: string | null; driver: RiskDriver }[];
  // D-229: dzienne zapisy (rosnąco), ostatni punkt = dziś. Opcjonalne - starsze API go nie zwraca.
  history?: RiskHistoryPoint[];
  minDepartmentSize: number;
  phishingWindowDays: number;
}

export const USERS_STATUS_SORT_FIELDS = ['name', 'email', 'department', 'completion', 'lastActivity'] as const;
export type UsersStatusSortField = (typeof USERS_STATUS_SORT_FIELDS)[number];

export interface UserStatusRow {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  departmentId: string | null;
  departmentName: string | null;
  completedMandatoryCoursesCount: number;
  totalMandatoryCoursesCount: number;
  completionPercentage: number | null;
  complianceStatus: ComplianceStatus;
  lastActivityAt: string | null;
}

export interface UsersStatusResponse {
  items: UserStatusRow[];
  total: number;
  page: number;
  pageSize: number;
}
