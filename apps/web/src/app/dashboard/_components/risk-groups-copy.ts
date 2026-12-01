import type { RiskGroupKind } from '@/lib/dashboard-insights-types';

// Teksty grup ryzyka (D-239) - wspólne dla karty i listy osób.
export const GROUP_COPY: Record<RiskGroupKind, { label: string; detail: string; bar: string }> = {
  FIRST_CLICK: { label: 'Pierwsze kliknięcie', detail: 'w ostatnich 90 dniach', bar: 'bg-danger' },
  REPEAT_CLICK: { label: 'Powtórne kliknięcie', detail: '2+ razy w ciągu 6 miesięcy', bar: 'bg-danger' },
  OVERDUE_TRAINING: { label: 'Zaległe szkolenia', detail: 'obowiązkowe po terminie', bar: 'bg-warning' },
  NEW_EMPLOYEES: { label: 'Nowi pracownicy', detail: 'pierwsze 30 dni', bar: 'bg-lilac' },
  MANAGEMENT_NIS2: { label: 'Kierownictwo bez ścieżki NIS2', detail: 'Wymaga oznaczenia kierownictwa - pojawi się w kolejnym etapie', bar: 'bg-lilac' },
};
