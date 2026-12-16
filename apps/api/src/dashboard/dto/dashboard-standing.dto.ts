import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';

// Kontrakt GET /dashboard/standing (karty „Liga działów” i „Zgodność i audyt”) i GET /dashboard/evidence?days=30|90|365 (pakiet dowodów)
// - dashboard etap B2, D-240. Ręcznie odwzorowany w apps/web/src/lib/dashboard-standing-types.ts - zmiana tutaj wymaga zmiany tam (ten sam
// dług co reszta typów dashboardu).

// --- Liga działów --------------------------------------------------------------------------------------------------------------

export interface LeagueDepartment {
  departmentId: string;
  name: string;
  /** Liczba AKTYWNYCH osób działu (mianownik punktów na osobę). */
  people: number;
  /** 100 punktów za każde szkolenie ukończone w kwartale, na osobę (zaokrąglone; bez premii za wynik i bez osiągnięć - D-240). */
  pointsPerPerson: number;
}

export interface DepartmentLeagueDto {
  /** Bieżący kwartał kalendarzowy w strefie organizacji. */
  quarter: { label: string; year: number; from: string; to: string };
  /** Organization.leaderboardEnabled - false: bez rankingu (`departments` puste), tylko notka z linkiem do Ustawień. */
  enabled: boolean;
  /** Dział w lidze od tylu aktywnych osób. */
  minDepartmentSize: number;
  /** Ile działów ma minimalną liczbę osób; liga pokazywana od 2. */
  minDepartments: number;
  /** Malejąco wg punktów na osobę (remis - nazwa). Puste, gdy ranking wyłączony albo mniej niż `minDepartments` działów. */
  departments: LeagueDepartment[];
}

// --- Zgodność i audyt ----------------------------------------------------------------------------------------------------------

export type ComplianceNormCode = 'NIS2' | 'RODO' | 'ISO27001' | 'DORA' | 'INTERNAL';

export interface ComplianceCoverage {
  /** Osoby w zakresie: konta ACTIVE bez operatorów platformy. */
  scopePeople: number;
  /** Osoby z co najmniej jednym aktywnym obowiązkowym przypisaniem i wszystkimi aktywnymi obowiązkowymi ukończonymi. */
  covered: number;
  /** % (całkowity) albo null, gdy nikogo w zakresie. */
  rate: number | null;
}

/**
 * Szkolenie kierownictwa (NIS2 art. 20 ust. 2, D-241): ile osób z kierownictwa (konta ACTIVE z `isManagement`, bez operatorów platformy)
 * ma ukończoną ścieżkę oznaczoną jako NIS2 dla zarządu. `boardPath` null = ścieżki nie wskazano (wtedy `completed` = 0).
 */
export interface ManagementCoverage {
  boardPath: { id: string; name: string } | null;
  /** Y - osoby z kierownictwa. */
  people: number;
  /** X - z nich z ukończoną ścieżką zarządu (ważny certyfikat albo wszystkie kursy zapisu ukończone). */
  completed: number;
}

/**
 * Pasek „Status pracowników” (D-350): osoby z zakresu wg AKTYWNYCH obowiązkowych przypisań - same liczby, suma = `scopePeople`.
 * `completed` = `covered`; `inProgress` - coś zaczęte albo część ukończona; `notStarted` - nic niezaczęte; `withoutMandatory` - bez obowiązkowych.
 */
export interface TrainingProgress {
  completed: number;
  inProgress: number;
  notStarted: number;
  withoutMandatory: number;
}

export interface DashboardComplianceDto extends ComplianceCoverage {
  progress: TrainingProgress;
  /** Dziś ten sam zakres dla każdej normy (wybór zakresu per norma - wkrótce); kolejność kafelków. */
  norms: { code: ComplianceNormCode; rate: number | null }[];
  /** Kierownictwo i ścieżka NIS2 dla zarządu (panel NIS2). */
  management: ManagementCoverage;
}

export class DashboardStandingDto {
  /** Strefa organizacji (IANA). */
  timezone!: string;
  league!: DepartmentLeagueDto;
  compliance!: DashboardComplianceDto;
}

// --- Pakiet dowodów ------------------------------------------------------------------------------------------------------------

export const EVIDENCE_PERIODS = [30, 90, 365] as const;
export type EvidencePeriodDays = (typeof EVIDENCE_PERIODS)[number];
export const DEFAULT_EVIDENCE_PERIOD: EvidencePeriodDays = 365;

export class EvidenceQueryDto {
  // Biała lista okresów - każda inna wartość to 400 z ValidationPipe.
  @IsOptional()
  @Type(() => Number)
  @IsIn(EVIDENCE_PERIODS)
  days?: EvidencePeriodDays;
}

export interface EvidenceCompletion {
  /** Imię i nazwisko; e-mail tylko zamiast brakującego imienia i nazwiska (minimalizacja jak ranking osób, D-230). */
  name: string;
  departmentName: string | null;
  courseTitle: string;
  completedAt: string;
}

export interface EvidenceCampaign {
  campaignId: string;
  name: string;
  windowStart: string;
  windowEnd: string;
  /** Dostarczone; null = mniej niż `minDelivered` (wtedy też bez wskaźników). */
  delivered: number | null;
  clickRate: number | null;
  submitRate: number | null;
  reportRate: number | null;
}

export interface EvidencePath {
  pathId: string;
  name: string;
  /** Osoby zapisane na ścieżkę. */
  enrolled: number;
  /** Ważne (nieunieważnione) certyfikaty ukończenia ścieżki. */
  certificatesValid: number;
}

/** Osoba z kierownictwa w pakiecie dowodów (D-241) - te same dane, które administrator widzi przy ścieżce („Osoby i certyfikaty”). */
export interface EvidenceManagementRow {
  /** Imię i nazwisko; e-mail tylko zamiast brakującego imienia i nazwiska. */
  name: string;
  departmentName: string | null;
  /** Numer ważnego certyfikatu ścieżki zarządu; null = brak (np. ukończona, a certyfikat jeszcze nie pobrany). */
  certificateNumber: string | null;
  /** Data ukończenia ścieżki zarządu; null = brak ukończenia. */
  completedAt: string | null;
}

export class DashboardEvidenceDto {
  organizationName!: string;
  timezone!: string;
  generatedAt!: string;
  periodDays!: EvidencePeriodDays;
  /** Początek okresu (ISO); koniec = `generatedAt`. */
  from!: string;
  visibilityDelayMinutes!: number;
  coverage!: ComplianceCoverage;
  completions!: { rows: EvidenceCompletion[]; total: number; truncated: boolean; limit: number };
  campaigns!: { minDelivered: number; rows: EvidenceCampaign[] };
  paths!: EvidencePath[];
  /** Ścieżka NIS2 dla zarządu: stan na dziś dla każdej osoby z kierownictwa (aktywne konta). `boardPath` null = ścieżki nie wskazano. */
  management!: { boardPath: { id: string; name: string } | null; rows: EvidenceManagementRow[] };
}
