'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Modal from '@/components/ui/Modal';
import { SelectField } from '@/components/ui/Fields';
import {
  DIFFICULTY_LABEL,
  isSimulationDifficulty,
  SIMULATION_DIFFICULTIES,
  type DepartmentWithDifficulty,
  type SimulationDifficulty,
} from '@/lib/simulation-difficulty';

// Okno „Ustaw trudność symulacji” (D-242): WSZYSTKIE działy organizacji (także te poniżej progu tabeli - trudność to ustawienie, nie
// dane o osobach), jedna lista wyboru na dział. Zapis wysyła tylko zmienione działy (BFF -> PUT /users/departments/simulation-difficulty,
// jedna transakcja po stronie API). To etykieta przy wyborze szablonu kampanii - nie zmienia istniejących kampanii.
const MAX_ITEMS_PER_REQUEST = 200;

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; departments: DepartmentWithDifficulty[] };

const GENERIC_SAVE_ERROR = 'Nie udało się zapisać trudności. Spróbuj ponownie.';
const PARTIAL_SAVE_NOTE = 'Część zmian mogła zostać zapisana - odśwież stronę.';

// Komunikat z API tylko przy 400 (walidacja, po polsku z ValidationPipe); inne statusy - własne teksty, bez przepuszczania treści serwera.
function messageOf(body: unknown, status: number): string {
  if (status === 404) return 'Któryś z działów został w międzyczasie usunięty. Zamknij okno, odśwież stronę i spróbuj ponownie.';
  if (status === 403) return 'Trudność symulacji może ustawić tylko administrator organizacji.';
  if (status === 429) return 'Za dużo zmian naraz - spróbuj za minutę.';
  if (status === 400) {
    const message = (body as { message?: unknown } | null)?.message;
    if (typeof message === 'string') return message;
  }
  return GENERIC_SAVE_ERROR;
}

/**
 * Zapis zmienionych działów; null = wszystko zapisane, inaczej komunikat błędu. Powyżej 200 zmian (rzadkie) - kolejnymi porcjami, każda to
 * osobna transakcja API, więc błąd dalszej porcji mówi wprost, że wcześniejsze mogły się zapisać.
 */
export async function saveDifficultyChanges(changed: { departmentId: string; difficulty: SimulationDifficulty }[]): Promise<string | null> {
  let saved = 0;
  try {
    for (let start = 0; start < changed.length; start += MAX_ITEMS_PER_REQUEST) {
      const response = await fetch('/api/users/departments/simulation-difficulty', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: changed.slice(start, start + MAX_ITEMS_PER_REQUEST) }),
      });
      if (!response.ok) {
        const message = messageOf(await response.json().catch(() => null), response.status);
        return saved > 0 ? `${message} ${PARTIAL_SAVE_NOTE}` : message;
      }
      saved += 1;
    }
    return null;
  } catch {
    const message = 'Nie udało się połączyć z serwerem. Spróbuj ponownie.';
    return saved > 0 ? `${message} ${PARTIAL_SAVE_NOTE}` : message;
  }
}

export default function DepartmentDifficultyDialog({
  onClose,
  onSaved,
  initialDepartments,
}: {
  onClose: () => void;
  onSaved: () => void;
  /** Podgląd (harness) i testy - bez pobierania listy. */
  initialDepartments?: DepartmentWithDifficulty[];
}) {
  const [load, setLoad] = useState<Load>(initialDepartments ? { state: 'ready', departments: initialDepartments } : { state: 'loading' });
  const [values, setValues] = useState<Record<string, SimulationDifficulty>>(() =>
    Object.fromEntries((initialDepartments ?? []).map((department) => [department.id, department.simulationDifficulty])),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialDepartments) return;
    let cancelled = false;
    fetch('/api/users/departments', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as DepartmentWithDifficulty[];
        const departments = data.map((department) => ({
          ...department,
          simulationDifficulty: isSimulationDifficulty(department.simulationDifficulty) ? department.simulationDifficulty : 'MEDIUM',
        }));
        if (cancelled) return;
        setValues(Object.fromEntries(departments.map((department) => [department.id, department.simulationDifficulty])));
        setLoad({ state: 'ready', departments });
      })
      .catch(() => {
        if (!cancelled) setLoad({ state: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [initialDepartments]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (load.state !== 'ready' || saving) return;
    const changed = load.departments
      .filter((department) => values[department.id] !== department.simulationDifficulty)
      .map((department) => ({ departmentId: department.id, difficulty: values[department.id] }));
    if (changed.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    const failure = await saveDifficultyChanges(changed);
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }

  return (
    <Modal labelledBy="difficulty-dialog-title" describedBy="difficulty-dialog-help" onClose={onClose} panelClassName="sm:max-w-lg">
      <h2 id="difficulty-dialog-title" className="mb-2 text-lg font-bold tracking-[-0.01em]">
        Trudność symulacji
      </h2>
      <p id="difficulty-dialog-help" className="mb-4 text-sm text-muted">
        Na razie to etykieta, która podpowiada wybór szablonu w kreatorze kampanii (Łagodna - wiadomości z wyraźnymi sygnałami, Bardzo
        trudna - mało oczywiste). Nie zmienia istniejących kampanii ani wysłanych wiadomości. Nowe działy mają trudność „Średnia”.
      </p>

      {load.state === 'loading' && (
        <p role="status" className="text-sm text-muted">
          Wczytywanie działów…
        </p>
      )}
      {load.state === 'error' && (
        <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
          Nie udało się wczytać działów. Zamknij okno i spróbuj ponownie za chwilę.
        </p>
      )}
      {load.state === 'ready' && load.departments.length === 0 && (
        <p className="rounded-btn border border-dashed border-border bg-raised p-4 text-sm text-muted">
          W organizacji nie ma jeszcze działów - dodasz je, przypisując ludzi do działów w zakładce Zespół.
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {load.state === 'ready' && load.departments.length > 0 && (
          <ul className="divide-y divide-border rounded-btn border border-border" aria-label="Działy">
            {load.departments.map((department) => {
              const id = `difficulty-${department.id}`;
              return (
                <li key={department.id} className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <label htmlFor={id} className="min-w-0 break-words text-sm font-medium text-ink-2">
                    {department.name}
                  </label>
                  <SelectField
                    id={id}
                    className="sm:w-44 sm:shrink-0"
                    value={values[department.id] ?? department.simulationDifficulty}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (isSimulationDifficulty(value)) setValues((current) => ({ ...current, [department.id]: value }));
                    }}
                  >
                    {SIMULATION_DIFFICULTIES.map((difficulty) => (
                      <option key={difficulty} value={difficulty}>
                        {DIFFICULTY_LABEL[difficulty]}
                      </option>
                    ))}
                  </SelectField>
                </li>
              );
            })}
          </ul>
        )}

        {error && (
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
          <button type="button" onClick={onClose} className="h-10 rounded-btn px-4 text-sm font-bold text-accent-ink hover:bg-accent-soft">
            Anuluj
          </button>
          {load.state === 'ready' && load.departments.length > 0 && (
            <button
              type="submit"
              disabled={saving}
              className="h-10 rounded-btn bg-accent-solid px-4 text-sm font-bold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {saving ? 'Zapisywanie…' : 'Zapisz'}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
