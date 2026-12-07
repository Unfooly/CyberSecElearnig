'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Lock } from 'lucide-react';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import type { RiskGroupsPeople } from '@/lib/dashboard-insights-types';
import { GROUP_COPY } from './risk-groups-copy';

// Osoby w grupach ryzyka (D-239) - jak ranking osób (RiskPeople, D-230): dane osobowe pobieramy DOPIERO na wyraźne kliknięcie, bo każdy wgląd
// zapisuje się w dzienniku wyników osobowych (zakres RISK_GROUPS). Bez włączonych wyników osobowych API zwraca 403 PERSONAL_RESULTS_DISABLED.
type State = { kind: 'idle' } | { kind: 'loading' } | { kind: 'disabled' } | { kind: 'error' } | { kind: 'ready'; data: RiskGroupsPeople };

export default function RiskGroupPeople() {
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
    <section aria-label="Osoby w grupach ryzyka" className="border-t border-border pt-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 text-xs text-muted">
          <Lock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          Lista osób wymaga włączonych wyników osobowych. Każde otwarcie zapisuje się w dzienniku.
        </p>
        {state.kind !== 'ready' && (
          <Button variant="secondary" size="sm" onClick={load} disabled={state.kind === 'loading'} className="shrink-0 self-start sm:self-auto">
            {state.kind === 'loading' ? 'Ładowanie…' : 'Pokaż osoby'}
          </Button>
        )}
      </div>

      <div aria-live="polite">
        {state.kind === 'disabled' && (
          <p className="mt-3 rounded-btn border border-border bg-raised p-3 text-sm">
            Wyniki osobowe są wyłączone, więc pokazujemy tylko liczby.{' '}
            <Link href="/dashboard/settings" className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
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
          <h3 className="text-sm font-bold text-ink-2">
            {GROUP_COPY[group.kind].label}{' '}
            <span className="font-semibold text-muted [font-variant-numeric:tabular-nums]">({group.total})</span>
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
