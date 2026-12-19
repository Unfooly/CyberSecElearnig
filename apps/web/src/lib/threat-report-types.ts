import type { PillTone } from '@/components/ui/Pill';

export const REPORT_STATUSES = ['NEW', 'IN_REVIEW', 'THREAT', 'SAFE'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const STATUS_LABELS: Record<ReportStatus, string> = {
  NEW: 'Nowe',
  IN_REVIEW: 'W analizie',
  THREAT: 'Zagrożenie',
  SAFE: 'Bezpieczne',
};

export const STATUS_TONES: Record<ReportStatus, PillTone> = {
  NEW: 'acc',
  IN_REVIEW: 'warn',
  // Zagrożenie odróżnione od „W analizie” (makieta zgłoszeń v2, D-292); sam kolor nigdy nie niesie stanu - plakietka ma tekst.
  THREAT: 'danger',
  SAFE: 'ok',
};

export const REPORT_SOURCES = ['WEB', 'OUTLOOK_ADDIN'] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];
export const SOURCE_LABELS: Record<ReportSource, string> = {
  WEB: 'Formularz w panelu',
  OUTLOOK_ADDIN: 'Przycisk w Outlooku',
};

/** Parametry listy ORG_ADMIN przyjmowane przez API (D-292). */
export const INBOX_PERIODS = ['30', '90', '365', 'all'] as const;
export type InboxPeriod = (typeof INBOX_PERIODS)[number];
/** `triage` (D-355): najpierw zgłoszenia do weryfikacji (nowe i w analizie), potem rozstrzygnięte; w obu grupach od najnowszych. */
export const INBOX_SORTS = ['-createdAt', 'createdAt', 'status', '-status', 'triage'] as const;
export type InboxSort = (typeof INBOX_SORTS)[number];
export const INBOX_SEARCH_MAX = 100;

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// Wiersz listy ORG_ADMIN: temat i nadawca do triażu, BEZ treści i BEZ zgłaszającego (tożsamość tylko w audytowanych szczegółach).
export interface AdminInboxItem {
  id: string;
  createdAt: string;
  status: ReportStatus;
  subject: string | null;
  senderText: string | null;
  senderDomain: string | null;
  // false = treść zgłoszenia została usunięta (retencja 90 dni).
  hasContent: boolean;
  /** Skąd przyszło zgłoszenie (D-285): formularz w panelu albo przycisk w Outlooku. Opcjonalne - starsze API go nie zwracało. */
  source?: 'WEB' | 'OUTLOOK_ADDIN';
}

/** Lista ORG_ADMIN v2 (D-292): liczniki statusów w wybranym okresie i czy organizacja ma jakiekolwiek zgłoszenie. */
export interface AdminInbox extends Page<AdminInboxItem> {
  counts: Record<ReportStatus, number>;
  hasAny: boolean;
}

/** Eksport listy (D-355): wszystkie strony naraz, te same pola co wiersz listy; `truncated` = więcej niż limit API. */
export interface AdminInboxExport {
  items: AdminInboxItem[];
  total: number;
  truncated: boolean;
}

/** Wpis dziennika eksportów listy (B-241, D-359): kto, kiedy, filtry (bez szukanej frazy - tylko to, że była) i liczba wierszy. */
export interface ReportExportEntry {
  id: string;
  createdAt: string;
  actorEmail: string;
  status: string | null;
  source: string | null;
  period: string;
  searchUsed: boolean;
  rowCount: number;
  truncated: boolean;
}

/** Strażnik odpowiedzi dziennika eksportów - BFF przekazuje ciało API bez sprawdzania kształtu. */
export function isReportExportList(value: unknown): value is { items: ReportExportEntry[]; total: number } {
  const { items, total } = (value as { items?: unknown; total?: unknown } | null) ?? {};
  return (
    typeof total === 'number' &&
    Array.isArray(items) &&
    items.every((item) => {
      const entry = item as Partial<ReportExportEntry> | null;
      return (
        typeof entry?.id === 'string' &&
        typeof entry.createdAt === 'string' &&
        typeof entry.actorEmail === 'string' &&
        typeof entry.period === 'string' &&
        typeof entry.rowCount === 'number'
      );
    })
  );
}

export interface ReportEvent {
  id: string;
  type: 'STATUS_CHANGED' | 'NOTE_ADDED';
  fromStatus: ReportStatus | null;
  toStatus: ReportStatus | null;
  note: string | null;
  actorEmail: string;
  createdAt: string;
}

export interface AdminReportDetail extends AdminInboxItem {
  reporter: { userId: string; name: string | null; email: string } | null;
  body: string | null;
  headers: string | null;
  comment: string | null;
  departmentName: string | null;
  events: ReportEvent[];
  // Ostatnie wglądy w szczegóły tego zgłoszenia (kto i kiedy), najnowsze pierwsze.
  views: ReportView[];
  // Podsumowanie wglądów per admin (liczba, pierwszy, ostatni).
  viewers: ReportViewer[];
}

export interface ReportViewer {
  actorEmail: string;
  count: number;
  firstAt: string;
  lastAt: string;
}

// Wynik zmiany statusu / dodania notatki: tylko status i historia (bez treści i zgłaszającego).
export interface ReportActionResult {
  id: string;
  status: ReportStatus;
  events: ReportEvent[];
}

export interface ReportView {
  id: string;
  actorEmail: string;
  createdAt: string;
}

// Widok kierownika działu: data, status, DOMENA nadawcy i powiązanie z symulacją. Bez tematu, pełnego nadawcy (dane osób
// trzecich), zgłaszającego, treści i notatek; bez zmian.
export interface DepartmentInboxItem {
  id: string;
  createdAt: string;
  // null dla zgłoszenia symulacyjnego.
  status: ReportStatus | null;
  senderDomain: string | null;
  isSimulation: boolean;
}

export interface DepartmentInbox extends Page<DepartmentInboxItem> {
  insufficientData: boolean;
  minGroupSize: number;
}
