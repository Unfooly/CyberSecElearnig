// Kontrakt GET /dashboard/standing i GET /dashboard/evidence?days=30|90|365 (D-240, dashboard etap B2) - ręczne odwzorowanie
// apps/api/src/dashboard/dto/dashboard-standing.dto.ts (ten sam dług co reszta typów dashboardu).

export interface LeagueDepartment {
  departmentId: string;
  name: string;
  /** Aktywne osoby działu. */
  people: number;
  /** 100 punktów za każde szkolenie ukończone w kwartale, na osobę (bez premii za wynik i bez osiągnięć). */
  pointsPerPerson: number;
}

export interface DepartmentLeague {
  quarter: { label: string; year: number; from: string; to: string };
  /** false = ranking wyłączony w Ustawieniach (leaderboardEnabled) - bez działów. */
  enabled: boolean;
  minDepartmentSize: number;
  minDepartments: number;
  /** Malejąco; puste, gdy ranking wyłączony albo za mało działów od `minDepartmentSize` osób. */
  departments: LeagueDepartment[];
}

export type ComplianceNormCode = 'NIS2' | 'RODO' | 'ISO27001' | 'DORA' | 'INTERNAL';

export interface ComplianceCoverage {
  /** Konta ACTIVE bez operatorów platformy. */
  scopePeople: number;
  /** Osoby z kompletem aktywnych obowiązkowych szkoleń (co najmniej jednym). */
  covered: number;
  rate: number | null;
}

/** Szkolenie kierownictwa (D-241): X (`completed`) z Y (`people`) osób z kierownictwa ma ukończoną ścieżkę NIS2 dla zarządu. */
export interface ManagementCoverage {
  /** null = ścieżki zarządu nie wskazano. */
  boardPath: { id: string; name: string } | null;
  people: number;
  completed: number;
}

/** Osoby z zakresu wg aktywnych obowiązkowych szkoleń (D-350) - same liczby, suma = `scopePeople`. */
export interface TrainingProgress {
  completed: number;
  inProgress: number;
  notStarted: number;
  withoutMandatory: number;
}

export interface DashboardCompliance extends ComplianceCoverage {
  /** Opcjonalne: starsze API go nie zwraca (wdrożenie po kolei) - wtedy bez paska. */
  progress?: TrainingProgress;
  norms: { code: ComplianceNormCode; rate: number | null }[];
  management: ManagementCoverage;
}

export interface DashboardStanding {
  timezone: string;
  league: DepartmentLeague;
  compliance: DashboardCompliance;
}

export type EvidencePeriodDays = 30 | 90 | 365;

export interface EvidenceCompletion {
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
  /** null = mniej niż `minDelivered` dostarczonych (wtedy bez wskaźników). */
  delivered: number | null;
  clickRate: number | null;
  submitRate: number | null;
  reportRate: number | null;
}

export interface EvidencePath {
  pathId: string;
  name: string;
  enrolled: number;
  certificatesValid: number;
}

/** Osoba z kierownictwa w pakiecie dowodów (D-241). */
export interface EvidenceManagementRow {
  /** Imię i nazwisko; e-mail tylko zamiast nich. */
  name: string;
  departmentName: string | null;
  /** Numer ważnego certyfikatu; null = brak (np. ukończona, certyfikat jeszcze nie pobrany). */
  certificateNumber: string | null;
  /** null = brak ukończenia. */
  completedAt: string | null;
}

export interface DashboardEvidence {
  organizationName: string;
  timezone: string;
  generatedAt: string;
  periodDays: EvidencePeriodDays;
  from: string;
  visibilityDelayMinutes: number;
  coverage: ComplianceCoverage;
  completions: { rows: EvidenceCompletion[]; total: number; truncated: boolean; limit: number };
  campaigns: { minDelivered: number; rows: EvidenceCampaign[] };
  paths: EvidencePath[];
  /** Ścieżka NIS2 dla zarządu: kierownictwo (aktywne konta), stan na dziś; `boardPath` null = ścieżki nie wskazano. */
  management: { boardPath: { id: string; name: string } | null; rows: EvidenceManagementRow[] };
}
