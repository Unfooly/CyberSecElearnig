// „Historia zmian” ustawień organizacji (B-199, D-246): kontrakt `GET /organization/settings/history` i opis wpisu prostym językiem.
// Wartości wpisów pochodzą z API (dziennik tylko do dopisywania); nieznany rodzaj albo kształt wartości opisujemy ogólnie, bez wywracania UI.

import { DIFFICULTY_LABEL, isSimulationDifficulty } from './simulation-difficulty';
import { REACTION_COPY, REACTION_GROUPS } from './risk-group-reactions';

export type SettingsHistoryKind =
  | 'RISK_GROUP_REACTION'
  | 'MANAGEMENT_FLAG'
  | 'BOARD_PATH'
  | 'SELF_JOIN'
  | 'LEADERBOARD'
  | 'MAIL_ANALYSIS_AI'
  | 'TRAINING_REMINDERS'
  | 'TIMEZONE'
  | 'DEPARTMENT_DIFFICULTY'
  | 'SSO_ENTRA'
  | 'ORGANIZATION_NAME'
  | 'ORGANIZATION_LOGO';

type AuditValue = Record<string, unknown> | null;

export interface SettingsHistoryEntry {
  id: string;
  createdAt: string;
  actorEmail: string;
  kind: SettingsHistoryKind | string;
  objectId: string | null;
  /** Osoba (bieżące imię i nazwisko; null = usunięte konto), ścieżka albo dział (nazwa z wpisu); dla pozostałych null. */
  objectLabel: string | null;
  oldValue: AuditValue;
  newValue: AuditValue;
}

export interface SettingsHistoryPage {
  items: SettingsHistoryEntry[];
  nextCursor: string | null;
}

export const isSettingsHistoryPage = (value: unknown): value is SettingsHistoryPage =>
  typeof value === 'object' &&
  value !== null &&
  Array.isArray((value as SettingsHistoryPage).items) &&
  ((value as SettingsHistoryPage).nextCursor === null || typeof (value as SettingsHistoryPage).nextCursor === 'string');

const field = (value: AuditValue, key: string): unknown => (value && typeof value === 'object' ? value[key] : undefined);
const onOff = (value: AuditValue, key = 'enabled'): string => (field(value, key) === true ? 'włączono' : 'wyłączono');
const quoted = (text: string | null, fallback: string) => (text ? `„${text}”` : fallback);

/** Opis wpisu: czego dotyczy (`subject`) i co się zmieniło (`change`). */
export function describeSettingsChange(entry: SettingsHistoryEntry): { subject: string; change: string } {
  const before = entry.oldValue;
  const after = entry.newValue;
  switch (entry.kind) {
    case 'SELF_JOIN':
      return { subject: 'Samodzielne dołączanie pracowników', change: onOff(after) };
    case 'LEADERBOARD':
      return { subject: 'Ranking pracowników', change: onOff(after) };
    case 'MAIL_ANALYSIS_AI':
      return { subject: 'Ocena maila przez AI w dodatku Outlooka', change: onOff(after) };
    case 'TRAINING_REMINDERS':
      return { subject: 'Przypomnienia o terminach szkoleń', change: onOff(after) };
    case 'TIMEZONE': {
      const from = field(before, 'timezone');
      const to = field(after, 'timezone');
      return { subject: 'Strefa czasowa', change: `${typeof from === 'string' ? from : '?'} → ${typeof to === 'string' ? to : '?'}` };
    }
    case 'ORGANIZATION_NAME': {
      // Nazwy to tekst administratora - w historii renderowane wyłącznie jako tekst.
      const from = field(before, 'name');
      const to = field(after, 'name');
      return { subject: 'Nazwa wyświetlana', change: `${quoted(typeof from === 'string' ? from : null, '?')} → ${quoted(typeof to === 'string' ? to : null, '?')}` };
    }
    case 'ORGANIZATION_LOGO': {
      // Wpis ma tylko skrót treści: brak → jest = wgrano, jest → brak = usunięto, inny skrót = zmieniono.
      const had = typeof field(before, 'logo') === 'string';
      const has = typeof field(after, 'logo') === 'string';
      return { subject: 'Logo organizacji', change: has ? (had ? 'zmieniono' : 'wgrano') : 'usunięto' };
    }
    case 'SSO_ENTRA':
      // Podłączenie/odłączenie: { connected }; przełącznik „Wymagaj”: { requireSso } (apps/api EntraSsoService).
      if (typeof field(after, 'connected') === 'boolean') {
        return { subject: 'Logowanie kontem Microsoft', change: field(after, 'connected') === true ? 'podłączono' : 'odłączono' };
      }
      return { subject: 'Wymagaj logowania kontem Microsoft', change: onOff(after, 'requireSso') };
    case 'MANAGEMENT_FLAG':
      return {
        subject: `Kierownictwo: ${entry.objectLabel ?? 'usunięte konto'}`,
        change: field(after, 'isManagement') === true ? 'oznaczono jako kierownictwo' : 'zdjęto oznaczenie kierownictwa',
      };
    case 'BOARD_PATH':
      return {
        subject: `Ścieżka NIS2 dla zarządu: ${quoted(entry.objectLabel, 'ścieżka')}`,
        change: after === null ? 'ścieżkę usunięto' : field(after, 'isBoardPath') === true ? 'oznaczono jako ścieżkę zarządu' : 'zdjęto oznaczenie',
      };
    case 'DEPARTMENT_DIFFICULTY': {
      const level = (value: AuditValue) => {
        const difficulty = field(value, 'difficulty');
        return isSimulationDifficulty(difficulty) ? DIFFICULTY_LABEL[difficulty] : '?';
      };
      return { subject: `Trudność symulacji działu ${quoted(entry.objectLabel, '')}`.trim(), change: `${level(before)} → ${level(after)}` };
    }
    case 'RISK_GROUP_REACTION': {
      const group = REACTION_GROUPS.find((candidate) => candidate === entry.objectId);
      const subject = `Reakcja automatyczna: ${group ? REACTION_COPY[group].label : 'grupa ryzyka'}`;
      const enabledBefore = field(before, 'enabled') === true;
      const enabledAfter = field(after, 'enabled') === true;
      // Szczegóły celu (kurs, ścieżka) pokazuje historia w oknie reakcji na dashboardzie.
      return { subject, change: enabledBefore !== enabledAfter ? onOff(after) : 'zmieniono kurs lub ścieżkę' };
    }
    default:
      return { subject: 'Ustawienia organizacji', change: 'zmieniono' };
  }
}
