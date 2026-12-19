// Kształty odpowiedzi apps/api dla modułu symulacji phishingowych (lustro DTO API).

export interface PhishingTemplate {
  id: string;
  scope: 'GLOBAL' | 'ORGANIZATION';
  key: string | null;
  name: string;
  subject: string;
  bodyHtml: string;
  // Tekst miniatury do galerii (D-295): z serwera, bez HTML, obrazów i linków, obcięty. Wstawiany WYŁĄCZNIE jako tekst.
  bodyPreview: string;
  lessonHtml: string;
  senderName: string;
  senderLocalPart: string;
  // Pełny adres nadawcy (część lokalna @ domena symulacji); null, gdy domena nieskonfigurowana.
  senderAddress: string | null;
  sourceTemplateId: string | null;
  updatedAt: string;
  // Pola listy szablonów (D-354; strona jednego szablonu ich nie ma): opis szablonu globalnego (klon dziedziczy; null = brak opisu)
  // i użycie w kampaniach organizacji. `clickRate` liczy serwer wyłącznie z kampanii z widocznym wynikiem.
  category?: string | null;
  difficulty?: TemplateDifficulty | null;
  usedCount?: number;
  clickRate?: number | null;
}

export type TemplateDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface PhishingTemplateEdit {
  id: string;
  templateId: string | null;
  templateName: string;
  action: 'CLONED' | 'UPDATED' | 'DELETED' | 'CREATED';
  changedFields: string[];
  actorEmail: string;
  createdAt: string;
}

export interface TemplatePreview {
  bodyHtml: string | null;
  lessonHtml: string | null;
  hasTrackingLink: boolean;
}

// Generator szkicu szablonu ze zrzutu maila (D-284).
export interface TemplateGeneratorStatus {
  enabled: boolean;
  limit: number;
  remaining: number;
  // Kiedy zwolni się najbliższe miejsce w dziennym limicie (null, gdy limit niewyczerpany).
  resetsAt: string | null;
}

export interface TemplateDraft {
  name: string;
  subject: string;
  senderName: string;
  senderLocalPart: string;
  bodyHtml: string;
  lessonHtml: string;
}

// Pola edytowalne szablonu (allowlista także w BFF).
export const TEMPLATE_EDITABLE_FIELDS = ['name', 'subject', 'senderName', 'senderLocalPart', 'bodyHtml', 'lessonHtml'] as const;

// --- Kampanie ---

export type CampaignStatus = 'SCHEDULED' | 'RUNNING' | 'COMPLETED' | 'CANCELLED';
export type AudienceType = 'ALL' | 'DEPARTMENTS' | 'USERS';

/** Szkic kampanii na liście (D-357, `GET /phishing/campaign-drafts`): bez osób - same liczby. */
export interface CampaignDraftListItem {
  id: string;
  name: string;
  templateId: string | null;
  templateName: string | null;
  audienceType: AudienceType;
  departmentCount: number;
  userCount: number;
  windowStart: string | null;
  windowEnd: string | null;
  updatedAt: string;
}

/** Osoba wskazana w szkicu - tyle, ile kreator pokazuje przy wyborze. */
export interface CampaignDraftUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

/** Szkic kampanii do wczytania w kreatorze (`GET /phishing/campaign-drafts/:id`). */
export interface CampaignDraft {
  id: string;
  name: string;
  templateId: string | null;
  audienceType: AudienceType;
  departmentIds: string[];
  users: CampaignDraftUser[];
  windowStart: string | null;
  windowEnd: string | null;
  updatedAt: string;
}

const DRAFT_AUDIENCES: readonly string[] = ['ALL', 'DEPARTMENTS', 'USERS'];
const isNullableString = (value: unknown): value is string | null => value === null || typeof value === 'string';

/** Kształt szkicu z API (strona serwerowa kreatora nie ufa odpowiedzi na słowo). */
export function isCampaignDraft(value: unknown): value is CampaignDraft {
  const draft = value as CampaignDraft | null;
  return (
    typeof draft === 'object' &&
    draft !== null &&
    typeof draft.id === 'string' &&
    typeof draft.name === 'string' &&
    isNullableString(draft.templateId) &&
    DRAFT_AUDIENCES.includes(draft.audienceType) &&
    Array.isArray(draft.departmentIds) &&
    draft.departmentIds.every((id) => typeof id === 'string') &&
    Array.isArray(draft.users) &&
    draft.users.every((user) => typeof user?.id === 'string' && typeof user.email === 'string' && isNullableString(user.firstName) && isNullableString(user.lastName)) &&
    isNullableString(draft.windowStart) &&
    isNullableString(draft.windowEnd)
  );
}

export function isCampaignDraftList(value: unknown): value is CampaignDraftListItem[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item: CampaignDraftListItem | null) =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        isNullableString(item.templateId) &&
        isNullableString(item.templateName) &&
        DRAFT_AUDIENCES.includes(item.audienceType) &&
        typeof item.departmentCount === 'number' &&
        typeof item.userCount === 'number' &&
        isNullableString(item.windowStart) &&
        isNullableString(item.windowEnd) &&
        typeof item.updatedAt === 'string',
    )
  );
}

export interface CampaignCounts {
  total: number;
  pending: number;
  sent: number;
  failed: number;
  // Dostawca MÓGŁ wysłać (timeout, przerwane zadanie) - "niepewne", nie ponawiane ("co najwyżej raz").
  uncertain: number;
}

export interface Campaign {
  id: string;
  name: string;
  status: CampaignStatus;
  audienceType: AudienceType;
  templateName: string;
  subject: string;
  senderName: string;
  senderAddress: string | null;
  windowStart: string;
  windowEnd: string;
  createdAt: string;
  cancelledAt: string | null;
  completedAt: string | null;
  createdByEmail: string;
  counts: CampaignCounts;
  failures: { code: string; count: number; uncertain: boolean }[];
  // Tylko na liście kampanii (D-293): sumy wyniku całej kampanii z progiem i z migawki godzinowej.
  results?: CampaignListResult;
}

// Wynik kampanii na liście: same sumy (bez osób i działów); poniżej progu minimalnej liczebności liczby są null.
export interface CampaignListResult {
  minGroupSize: number;
  dataAsOf: string;
  insufficientData: boolean;
  delivered: number | null;
  clicked: number | null;
  submitted: number | null;
  reported: number | null;
  clickRate: number | null;
  reportRate: number | null;
}

export interface Audience {
  type: AudienceType;
  departmentIds?: string[];
  userIds?: string[];
}

export interface PhishingConfig {
  transport: string;
  configured: boolean;
  reason: string | null;
  senderDomain: string | null;
  landingHost: string | null;
  // "log" (tryb deweloperski) nic nie wysyła.
  sendsRealMail: boolean;
}

// --- Wyniki ---

export type ResultRowKind = 'DEPARTMENT' | 'NO_DEPARTMENT' | 'OTHER' | 'ALL';

export interface ResultRow {
  kind: ResultRowKind;
  departmentId: string | null;
  name: string;
  // true = za mało osób (próg minimalnej liczebności): liczby i procenty są null.
  insufficientData: boolean;
  delivered: number | null;
  clicked: number | null;
  submitted: number | null;
  // Zgłosiło wiadomość jako podejrzaną i - w tym - zgłosiło PO kliknięciu (ta sama grupa i ten sam próg co pozostałe liczby).
  reported: number | null;
  reportedAfterClick: number | null;
  // W tym: zgłosiło z okienka „Sprawdź maila” w Outlooku, po zobaczeniu oceny (D-288). Opcjonalne dla starszych odpowiedzi/snapshotów.
  reportedAfterAnalysis?: number | null;
  clickRate: number | null;
  submitRate: number | null;
  reportRate: number | null;
}

export interface ResultsView {
  scope: 'ORGANIZATION' | 'DEPARTMENT';
  minGroupSize: number;
  campaign: { id: string; name: string; status: string; windowStart: string; windowEnd: string } | null;
  // null dla DEPARTMENT_MANAGER (metadane całej organizacji).
  campaignsCount: number | null;
  // Chwila policzenia agregatów: odświeżane nie częściej niż raz na godzinę (ograniczenie obserwacji zmian w czasie
  // rzeczywistym). Opcjonalne w typie dla zgodności ze starszymi odpowiedziami/testami.
  dataAsOf?: string;
  total: ResultRow | null;
  departments: ResultRow[];
}

export type DeliveryStatus = 'SENT' | 'FAILED' | 'UNCERTAIN' | 'PENDING';
export const PEOPLE_FILTERS = ['ALL', 'PROBLEMS', 'CLICKED', 'SUBMITTED', 'REPORTED'] as const;
export type PeopleFilter = (typeof PEOPLE_FILTERS)[number];

export const PEOPLE_FILTER_LABELS: Record<PeopleFilter, string> = {
  ALL: 'Wszyscy odbiorcy',
  PROBLEMS: 'Nieudane i niepewne',
  CLICKED: 'Kliknęli',
  SUBMITTED: 'Wysłali formularz',
  REPORTED: 'Zgłosili wiadomość',
};

export interface PersonResult {
  userId: string | null;
  name: string | null;
  email: string | null;
  departmentName: string | null;
  delivery: DeliveryStatus;
  failureCode: string | null;
  sentAt: string | null;
  clickedAt: string | null;
  submittedAt: string | null;
  // Zgłosił(a) wiadomość jako podejrzaną; reportedAfterClick = kliknął(ęła), a potem zgłosił(a).
  reportedAt: string | null;
  reportedAfterClick: boolean;
  // Zgłosił(a) z okienka „Sprawdź maila”, po zobaczeniu oceny (D-288). Opcjonalne dla starszych odpowiedzi.
  reportedAfterAnalysis?: boolean;
}

export interface PersonalResultsSettings {
  personalResultsEnabled: boolean;
  justification: string | null;
  changedByEmail: string | null;
  updatedAt: string | null;
}

export interface VisibilityAuditEntry {
  id: string;
  action: 'ENABLED' | 'DISABLED' | 'VIEWED' | 'EXPORTED';
  justification: string | null;
  campaignId: string | null;
  // Zakres wglądu/eksportu i liczba zwróconych osób (tylko VIEWED/EXPORTED).
  filter: string | null;
  rowCount: number | null;
  actorEmail: string;
  createdAt: string;
}

export const AUDIT_ACTION_LABELS: Record<VisibilityAuditEntry['action'], string> = {
  ENABLED: 'Włączono wyniki osobowe',
  DISABLED: 'Wyłączono wyniki osobowe',
  VIEWED: 'Wgląd w wyniki osobowe',
  EXPORTED: 'Eksport CSV wyników osobowych',
};

export const DELIVERY_LABELS: Record<DeliveryStatus, string> = {
  SENT: 'Wysłano',
  FAILED: 'Nieudane',
  UNCERTAIN: 'Niepewne',
  PENDING: 'Oczekuje',
};

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  SCHEDULED: 'Zaplanowana',
  RUNNING: 'W trakcie',
  COMPLETED: 'Zakończona',
  CANCELLED: 'Anulowana',
};

// Opisy kodów porażek (kody nie zawierają danych osobowych).
export const FAILURE_LABELS: Record<string, string> = {
  TIMEOUT_UNKNOWN: 'Przekroczony czas - dostawca mógł wysłać wiadomość',
  RESULT_UNKNOWN: 'Nieznany wynik wysyłki - dostawca mógł wysłać wiadomość',
  INTERRUPTED_UNKNOWN: 'Wysyłka przerwana (restart/awaria) - dostawca mógł wysłać wiadomość',
  CANCELLED: 'Kampania anulowana przed wysyłką',
  WINDOW_EXPIRED: 'Okno wysyłki minęło przed wysłaniem',
  RECIPIENT_REMOVED: 'Pracownik usunięty lub nieaktywny w chwili wysyłki',
  COMPOSE_FAILED: 'Nie udało się złożyć wiadomości',
};

export function failureLabel(code: string): string {
  if (/^HTTP_5\d\d$/.test(code)) {
    return `Błąd serwera dostawcy (${code}) - dostawca mógł wysłać wiadomość`;
  }
  return FAILURE_LABELS[code] ?? (code.startsWith('HTTP_') || code.startsWith('SMTP_') ? `Odrzucone przez dostawcę (${code})` : code);
}
