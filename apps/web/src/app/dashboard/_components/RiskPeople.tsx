'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, UsersSolid } from '@/components/icons';
import InfoTip from '@/components/ui/InfoTip';
import Pill from '@/components/ui/Pill';
import { CARD_LINK, SOFT_BUTTON } from './DashCard';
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

function useRiskPeopleLoader() {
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

  return { state, load };
}

const PeopleContext = createContext<ReturnType<typeof useRiskPeopleLoader> | null>(null);

/**
 * Wspólny stan listy osób dla karty „Ryzyko ludzkie & Postęp szkoleń” (D-314, makieta 1:1): przycisk-link „Osoby najbardziej narażone →”
 * stoi pod zegarem i składowymi, a wynik rozwija się pod całą kartą (`RiskPeopleResults`).
 */
export function RiskPeopleScope({ children }: { children: ReactNode }) {
  const value = useRiskPeopleLoader();
  return <PeopleContext.Provider value={value}>{children}</PeopleContext.Provider>;
}

function usePeopleContext() {
  const value = useContext(PeopleContext);
  if (!value) throw new Error('RiskPeopleLink/RiskPeopleResults wymagają RiskPeopleScope');
  return value;
}

/** „Osoby najbardziej narażone →” - pobiera listę dopiero po kliknięciu (wgląd zapisuje się w dzienniku). */
export function RiskPeopleLink() {
  const { state, load } = usePeopleContext();
  // Po wczytaniu lista jest pod kartą - ponowne kliknięcie zapisałoby kolejny wgląd w dzienniku. `aria-disabled` zamiast `disabled`:
  // kliknięty przycisk zostaje fokusowalny (fokus nie spada na <body>), a po wyniku fokus przechodzi na nagłówek wyników.
  const blocked = state.kind === 'loading' || state.kind === 'ready';
  return (
    <span className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => {
          if (!blocked) void load();
        }}
        aria-disabled={blocked || undefined}
        aria-controls="risk-people-results"
        // Po wczytaniu listy szary (D-342: fiolet sugerowałby akcję, a ponowne kliknięcie nic nie robi).
        className={`${CARD_LINK} text-left aria-disabled:cursor-default aria-disabled:text-muted aria-disabled:hover:no-underline`}
      >
        {state.kind === 'loading' ? 'Ładowanie…' : 'Osoby najbardziej narażone'}
        <ArrowRight aria-hidden="true" size={15} strokeWidth={2} />
      </button>
      <InfoTip label="Osoby najbardziej narażone: zasady">Wymaga włączonych wyników osobowych. Każdy wgląd zapisuje się w dzienniku.</InfoTip>
    </span>
  );
}

/** Wynik pobrania listy osób - pod całą kartą (pełna szerokość), z regionem na żywo. */
export function RiskPeopleResults() {
  const { state } = usePeopleContext();
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = state.kind !== 'idle' && state.kind !== 'loading';
  // Wynik jest pod całą kartą (daleko od przycisku) - fokus na jego nagłówek. Stan inny niż idle powstaje wyłącznie po kliknięciu.
  useEffect(() => {
    if (shown) heading.current?.focus();
  }, [shown]);
  return (
    // Bez aria-live: fokus przechodzi na nagłówek wyniku (region na żywo czytałby początek drugi raz).
    <div id="risk-people-results" className={shown ? 'mt-5 border-t border-border pt-4' : ''}>
      {shown && (
        <h3 ref={heading} tabIndex={-1} className={`rounded text-sm font-semibold ${FOCUS_RING}`}>
          Osoby najbardziej narażone
        </h3>
      )}
      <PeopleOutcome state={state} />
    </div>
  );
}

export default function RiskPeople() {
  const { state, load } = useRiskPeopleLoader();

  return (
    <section aria-labelledby="risk-people-heading" className="mt-4 border-t border-border pt-4">
      <div className="flex min-h-[34px] items-center gap-3">
        <UsersSolid size={20} aria-hidden="true" className="shrink-0" />
        <h3 id="risk-people-heading" className="text-sm font-medium">
          Osoby najbardziej narażone
        </h3>
        <InfoTip label="Osoby najbardziej narażone: zasady">Wymaga włączonych wyników osobowych. Każdy wgląd zapisuje się w dzienniku.</InfoTip>
        {state.kind !== 'ready' && (
          <button type="button" onClick={load} disabled={state.kind === 'loading'} className={`ml-auto ${SOFT_BUTTON}`}>
            {state.kind === 'loading' ? 'Ładowanie…' : 'Pokaż osoby'}
          </button>
        )}
      </div>

      <div aria-live="polite">
        <PeopleOutcome state={state} />
      </div>
    </section>
  );
}

function PeopleOutcome({ state }: { state: State }) {
  return (
    <>
        {state.kind === 'disabled' && (
          <p className="mt-3 rounded-btn border border-border bg-paper p-3 text-sm">
            Wyniki osobowe są wyłączone, więc pokazujemy tylko działy.{' '}
            <Link href="/dashboard/settings?sekcja=prywatnosc" className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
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
    </>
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
