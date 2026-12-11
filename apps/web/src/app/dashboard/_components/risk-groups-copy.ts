import type { ManagementUnavailableReason, RiskGroupKind } from '@/lib/dashboard-insights-types';

// Teksty grup ryzyka (D-239) - wspólne dla karty i listy osób.
// `short` - etykieta wiersza w karcie wg makiety `dashboard-pelny` (D-299); `label` - pełna nazwa (lista osób, dymki).
export const GROUP_COPY: Record<RiskGroupKind, { label: string; short: string; detail: string; bar: string }> = {
  FIRST_CLICK: { label: 'Pierwsze kliknięcie', short: 'Pierwsze kliknięcie', detail: 'w ostatnich 90 dniach', bar: 'bg-danger' },
  REPEAT_CLICK: { label: 'Powtórne kliknięcie', short: 'Powtórne kliknięcie', detail: '2+ razy w ciągu 6 miesięcy', bar: 'bg-danger' },
  OVERDUE_TRAINING: { label: 'Zaległe szkolenia', short: 'Zaległe szkolenia', detail: 'obowiązkowe po terminie', bar: 'bg-warning' },
  NEW_EMPLOYEES: { label: 'Nowi pracownicy', short: 'Nowi pracownicy', detail: 'pierwsze 30 dni', bar: 'bg-lilac' },
  MANAGEMENT_NIS2: { label: 'Kierownictwo bez ścieżki NIS2', short: 'Kierownictwo bez NIS2', detail: 'bez ukończonej ścieżki NIS2 dla zarządu', bar: 'bg-lilac' },
};

/**
 * Wskazówka, gdy grupy kierownictwa nie da się policzyć (D-241) - wspólna dla grup ryzyka i karty zgodności. Najpierw ścieżka zarządu,
 * potem oznaczenie kierownictwa (ta sama kolejność co w API).
 */
export const MANAGEMENT_SETUP: Record<ManagementUnavailableReason, { text: string; href: string }> = {
  NO_BOARD_PATH: { text: 'Wskaż ścieżkę NIS2 dla zarządu w Przypisaniach', href: '/dashboard/assignments' },
  NO_MANAGEMENT: { text: 'Oznacz kierownictwo w zakładce Zespół', href: '/dashboard/users' },
};
