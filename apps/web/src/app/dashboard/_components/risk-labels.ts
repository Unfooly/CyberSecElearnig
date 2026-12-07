import type { PillTone } from '@/components/ui/Pill';
import { plural } from '@/lib/plural';
import type { RiskDriver, RiskLevel } from '@/lib/dashboard-types';

// Wspólne etykiety wskaźnika ryzyka (D-228/D-230) dla karty ryzyka (OverviewRiskCard), tabeli działów (DepartmentsRiskTable) i listy osób (RiskPeople).

export const LEVEL_LABEL: Record<RiskLevel, string> = { LOW: 'Niskie ryzyko', MEDIUM: 'Średnie ryzyko', HIGH: 'Wysokie ryzyko' };
export const LEVEL_SHORT: Record<RiskLevel, string> = { LOW: 'niskie', MEDIUM: 'średnie', HIGH: 'wysokie' };
export const LEVEL_TONE: Record<RiskLevel, PillTone> = { LOW: 'ok', MEDIUM: 'warn', HIGH: 'danger' };

const formatPercent = (value: number) => `${String(value).replace('.', ',')}%`;

/** Czynnik ryzyka grupy (organizacja, dział) jako zdanie dla admina. */
export function driverText(driver: RiskDriver): string {
  switch (driver.code) {
    case 'OVERDUE':
      return `${driver.value} ${plural(driver.value, 'zaległe szkolenie', 'zaległe szkolenia', 'zaległych szkoleń')}`;
    case 'INCOMPLETE':
      return `${formatPercent(driver.value)} obowiązkowych szkoleń nieukończonych`;
    case 'CLICKS':
      return `${formatPercent(driver.value)} kliknęło w symulację phishingu`;
    case 'SUBMITS':
      return `${formatPercent(driver.value)} wpisało dane na fałszywej stronie`;
    case 'LOW_REPORTING':
      return driver.value === 0 ? 'nikt nie zgłosił symulacji jako podejrzanej' : `tylko ${formatPercent(driver.value)} zgłosiło symulację jako podejrzaną`;
  }
}
