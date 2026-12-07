'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Users } from 'lucide-react';
import Button from '@/components/ui/Button';
import Pill from '@/components/ui/Pill';
import { FOCUS_RING } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import type { RiskPeople as RiskPeopleData, RiskPerson } from '@/lib/dashboard-types';
import { driverText, LEVEL_SHORT, LEVEL_TONE } from './risk-labels';

/** Powody dla JEDNEJ osoby - liczby z jej symulacji („2 z 3”) zamiast procentów grupy; szkolenia jak dla działu. */
export function personReasons(person: RiskPerson): string[] {
  const { delivered, clicked, submitted, reported } = person.simulations;
  const reasons: string[] = [];
  for (const driver of person.drivers) {
    // „z N symulacji” - dopełniacz jest ten sam dla każdej liczby.
    if (driver.code === 'SUBMITS') reasons.push(`wpisane dane w ${submitted} z ${delivered} symulacji`);
    else if (driver.code === 'CLICKS') reasons.push(`kliknięcie w ${clicked} z ${delivered} symulacji`);
    else if (driver.code === 'LOW_REPORTING') reasons.push(`zgłoszone ${reported} z ${delivered} symulacji`);
    else reasons.push(driverText(driver));
  }
  return reasons;
}

// Ryzyko pojedynczych osób (D-230). Dane osobowe pobieramy DOPIERO na wyraźne kliknięcie - każdy wgląd zapisuje się w dzienniku
// wyników osobowych, więc nie odpalamy go przy każdym wejściu na dashboard. Bez włączonych wyników osobowych API zwraca 403
// PERSONAL_RESULTS_DISABLED - pokazujemy, gdzie je włączyć.
type State = { kind: 'idle' } | { kind: 'loading' } | { kind: 'disabled' } | { kind: 'error' } | { kind: 'ready'; data: RiskPeopleData };

// `standalone` - osobna karta w zakładce „Działy i ludzie” (przebudowa 2026-12-07), bez separatora od karty ryzyka.
export default function RiskPeople({ standalone = false }: { standalone?: boolean }) {
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function load() {
    setState({ kind: 'loading' });
    try {
      const response = await fetch('/api/dashboard/risk/people');
      if (response.ok) {
        setState({ kind: 'ready', data: (await response.json()) as RiskPeopleData });
        return;
      }
      const body = (await response.json().catch(() => null)) as { code?: string } | null;
      setState({ kind: body?.code === 'PERSONAL_RESULTS_DISABLED' ? 'disabled' : 'error' });
    } catch {
      setState({ kind: 'error' });
    }
  }

  return (
    <section aria-labelledby="risk-people-heading" className={standalone ? '' : 'mt-6 border-t border-border pt-5'}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          {standalone ? (
            <h2 id="risk-people-heading" className="flex items-center gap-2 text-base font-extrabold">
              <Users size={16} aria-hidden="true" /> Osoby najbardziej narażone
            </h2>
          ) : (
            <h3 id="risk-people-heading" className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.06em] text-muted">
              <Users size={16} aria-hidden="true" /> Osoby najbardziej narażone
            </h3>
          )}
          <p className="mt-1 text-xs text-muted">Wymaga włączonych wyników osobowych. Każdy wgląd zapisuje się w dzienniku.</p>
        </div>
        {state.kind !== 'ready' && (
          <Button variant="secondary" onClick={load} disabled={state.kind === 'loading'} className="self-start sm:self-auto">
            {state.kind === 'loading' ? 'Ładowanie…' : 'Pokaż osoby'}
          </Button>
        )}
      </div>

      <div aria-live="polite">
        {state.kind === 'disabled' && (
          <p className="mt-3 rounded-btn border border-border bg-paper p-3 text-sm">
            Wyniki osobowe są wyłączone, więc pokazujemy tylko działy.{' '}
            <Link href="/dashboard/settings" className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
              Włącz je w ustawieniach
            </Link>{' '}
            (wymaga uzasadnienia).
          </p>
        )}
        {state.kind === 'error' && (
          <p role="alert" className="mt-3 rounded-btn bg-danger-soft p-3 text-sm text-danger">
            Nie udało się pobrać listy. Spróbuj ponownie za chwilę.
          </p>
        )}
        {state.kind === 'ready' && <PeopleList data={state.data} />}
      </div>
    </section>
  );
}

function PeopleList({ data }: { data: RiskPeopleData }) {
  if (data.people.length === 0) {
    return <p className="mt-3 text-sm text-muted">Nikt nie ma jeszcze wyniku - brak przypisanych szkoleń obowiązkowych i symulacji.</p>;
  }
  return (
    <>
      <ul className="mt-3 divide-y divide-border">
        {data.people.map((person) => (
          <li key={person.userId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
            <span className="flex min-w-0 flex-col">
              <span className="break-words font-semibold">{person.name ?? person.email ?? 'Bez nazwy'}</span>
              <span className="truncate text-xs text-muted">{person.departmentName ?? 'Bez działu'}</span>
            </span>
            <span className="order-3 col-span-2 min-w-0 text-sm text-muted sm:order-none sm:col-span-1">
              {person.drivers.length > 0 ? personReasons(person).slice(0, 2).join(' · ') : 'Bez wyraźnych słabych punktów'}
            </span>
            {person.level !== null && (
              <span className="justify-self-end">
                <Pill tone={LEVEL_TONE[person.level]}>
                  {person.score} · {LEVEL_SHORT[person.level]}
                </Pill>
              </span>
            )}
          </li>
        ))}
      </ul>
      {data.totalScored > data.people.length && (
        <p className="mt-2 text-xs text-muted">
          Pokazujemy {data.people.length} z {data.totalScored} {plural(data.totalScored, 'osoby', 'osób', 'osób')} z wynikiem.
        </p>
      )}
    </>
  );
}
