'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { FOCUS_RING } from '@/components/ui/Button';
import InfoTip from '@/components/ui/InfoTip';
import { ArrowRight } from '@/components/icons';
import { CARD_LINK } from './DashCard';
import { plural } from '@/lib/plural';
import type { RiskGroupsPeople } from '@/lib/dashboard-insights-types';
import { GROUP_COPY } from './risk-groups-copy';

// Osoby w grupach ryzyka (D-239) - jak ranking osób (RiskPeople, D-230): dane osobowe pobieramy DOPIERO na wyraźne kliknięcie, bo każdy wgląd
// zapisuje się w dzienniku wyników osobowych (zakres RISK_GROUPS). Bez włączonych wyników osobowych API zwraca 403 PERSONAL_RESULTS_DISABLED.
type State = { kind: 'idle' } | { kind: 'loading' } | { kind: 'disabled' } | { kind: 'error' } | { kind: 'ready'; data: RiskGroupsPeople };

/** `aside` - dodatkowa akcja po prawej w wierszu linku (np. „Reakcje automatyczne →”), przy braku miejsca w nowej linii. */
export default function RiskGroupPeople({ aside }: { aside?: ReactNode } = {}) {
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function load() {
    setState({ kind: 'loading' });
    try {
      const response = await fetch('/api/dashboard/risk-groups/people');
      if (response.ok) {
        setState({ kind: 'ready', data: (await response.json()) as RiskGroupsPeople });
        return;
      }
      const body = (await response.json().catch(() => null)) as { code?: string } | null;
      setState({ kind: body?.code === 'PERSONAL_RESULTS_DISABLED' ? 'disabled' : 'error' });
    } catch {
      setState({ kind: 'error' });
    }
  }

  return (
    <section aria-label="Osoby w grupach ryzyka" className="mt-4 border-t border-border pt-4">
      {/* Makieta „new desig” 1:1 (D-314): link „Pokaż listę osób →” pod grupami; po wczytaniu - nagłówek „Lista osób”. */}
      <div className="flex min-h-[34px] flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex items-center gap-1.5">
          {state.kind === 'ready' ? (
            <p className="text-sm font-medium">Lista osób</p>
          ) : (
            <button type="button" onClick={load} disabled={state.kind === 'loading'} className={`${CARD_LINK} disabled:cursor-wait`}>
              {state.kind === 'loading' ? 'Ładowanie…' : 'Pokaż listę osób'}
              <ArrowRight aria-hidden="true" size={15} strokeWidth={2} />
            </button>
          )}
          <InfoTip label="Lista osób: zasady">Lista osób wymaga włączonych wyników osobowych. Każde otwarcie zapisuje się w dzienniku.</InfoTip>
        </span>
        {aside && <span className="ml-auto print:hidden">{aside}</span>}
      </div>

      <div aria-live="polite">
        {state.kind === 'disabled' && (
          <p className="mt-3 rounded-btn border border-border bg-raised p-3 text-sm">
            Wyniki osobowe są wyłączone, więc pokazujemy tylko liczby.{' '}
            <Link href="/dashboard/settings?sekcja=prywatnosc" className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
              Włącz je w ustawieniach
            </Link>{' '}
            (wymaga uzasadnienia).
          </p>
        )}
        {state.kind === 'error' && (
          <p role="alert" className="mt-3 rounded-btn bg-danger-soft p-3 text-sm text-danger-ink">
            Nie udało się pobrać listy. Spróbuj ponownie za chwilę.
          </p>
        )}
        {state.kind === 'ready' && <GroupLists data={state.data} />}
      </div>
    </section>
  );
}

function GroupLists({ data }: { data: RiskGroupsPeople }) {
  return (
    <div className="mt-3 flex flex-col gap-4">
      {data.groups.map((group) => (
        <div key={group.kind}>
          <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-muted">
            {GROUP_COPY[group.kind].label} · {group.total}
          </h3>
          {group.people.length === 0 ? (
            <p className="mt-1 text-sm text-muted">Nikogo w tej grupie.</p>
          ) : (
            <ul className="mt-1 divide-y divide-border">
              {group.people.map((person) => (
                <li key={person.userId} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm">
                  <span className="min-w-0 break-words font-semibold">{person.name ?? person.email ?? 'Bez nazwy'}</span>
                  <span className="text-xs text-muted">{person.departmentName ?? 'Bez działu'}</span>
                </li>
              ))}
            </ul>
          )}
          {group.total > group.people.length && (
            <p className="mt-1 text-xs text-muted">
              Pokazujemy {group.people.length} z {group.total} {plural(group.total, 'osoby', 'osób', 'osób')}.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
