import { plural } from './plural';

// Trudność symulacji działu (D-242, apps/api `SimulationDifficulty`). Na razie tylko etykieta podpowiadana przy wyborze szablonu
// kampanii - nie zmienia istniejących kampanii ani tego, co wysyłamy.
export type SimulationDifficulty = 'EASY' | 'MEDIUM' | 'HARD' | 'VERY_HARD';

/** Od najłagodniejszej; pozycja + 1 = liczba wypełnionych segmentów miernika. */
export const SIMULATION_DIFFICULTIES: readonly SimulationDifficulty[] = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];

export const DIFFICULTY_LABEL: Record<SimulationDifficulty, string> = {
  EASY: 'Łagodna',
  MEDIUM: 'Średnia',
  HARD: 'Trudna',
  VERY_HARD: 'Bardzo trudna',
};

export const difficultyLevel = (difficulty: SimulationDifficulty) => SIMULATION_DIFFICULTIES.indexOf(difficulty) + 1;

export const isSimulationDifficulty = (value: unknown): value is SimulationDifficulty =>
  typeof value === 'string' && (SIMULATION_DIFFICULTIES as readonly string[]).includes(value);

const HINT_LIMIT = 8;

/**
 * Linia podpowiedzi w kreatorze kampanii: „<prefix>: Finanse - Trudna, Sprzedaż - Średnia” (najwyżej 8 działów, reszta jako „i N
 * innych”). null, gdy żaden dział nie ma trudności (brak działów albo starsze API).
 */
export function difficultyHint(departments: { name: string; simulationDifficulty?: SimulationDifficulty }[], prefix: string): string | null {
  const known = departments.filter((department) => department.simulationDifficulty && isSimulationDifficulty(department.simulationDifficulty));
  if (known.length === 0) return null;
  const listed = known.slice(0, HINT_LIMIT).map((department) => `${department.name} - ${DIFFICULTY_LABEL[department.simulationDifficulty as SimulationDifficulty]}`);
  const rest = known.length - listed.length;
  return `${prefix}: ${listed.join(', ')}${rest > 0 ? ` i ${rest} ${plural(rest, 'inny', 'inne', 'innych')}` : ''}.`;
}

/** Wiersz GET /users/departments (D-242: z trudnością symulacji). */
export interface DepartmentWithDifficulty {
  id: string;
  name: string;
  simulationDifficulty: SimulationDifficulty;
}
