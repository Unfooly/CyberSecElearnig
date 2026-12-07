'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { CheckSquare, FileText, ShieldCheck } from 'lucide-react';
import Card from '@/components/ui/Card';
import { ButtonLink, FOCUS_RING } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import type { ComplianceNormCode, DashboardCompliance, ManagementCoverage } from '@/lib/dashboard-standing-types';
import { IN_UNFOOLY, managementSummary, NIS2_BAR_NOTE, NORM_BY_CODE, NORMS, SAME_SCOPE_NOTE } from './compliance-copy';
import { MANAGEMENT_SETUP } from './risk-groups-copy';
import InfoTip from './InfoTip';

// „Zgodność i audyt” (D-240, etap B2): kafelki norm z paskiem = % osób w zakresie z ukończonymi wymaganymi szkoleniami (dziś ten sam zakres
// dla każdej normy) i panel „Czego wymaga” / „Co masz w Unfooly” dla wybranej normy. Kafelki to zakładki WAI-ARIA (tablist / tab z
// aria-selected / tabpanel, strzałki, Home, End; bez aria-live). Panel jest pod kafelkami (w karcie na pół szerokości panel z boku, jak na
// makiecie, byłby za wąski). Słownictwo: „pomaga udokumentować”, „dowody szkoleń” - nigdy
// obietnica zgodności (test zakazanych sformułowań). Przycisk prowadzi do pakietu dowodów (/dashboard/evidence).

const DETAIL_ID = 'compliance-detail';
const tabId = (code: ComplianceNormCode) => `compliance-tab-${code}`;

/** Kolor paska pokrycia: poniżej 50% - ostrzeżenie, 50-89% - akcent, od 90% - sukces (procent zawsze obok - kolor nie jest jedynym sygnałem). */
export function coverageBarClass(rate: number): string {
  if (rate >= 90) return 'bg-success';
  if (rate >= 50) return 'bg-accent';
  return 'bg-warning';
}

/**
 * Każda norma ma ten sam wynik co pasek całej organizacji (zakres jest dziś wspólny) - wtedy wystarczy jeden pasek (D-281). Porównanie też z
 * `compliance.rate`, bo to on jest na wspólnym pasku - inaczej pasek „Wszystkie normy” mógłby pokazać liczbę, której nie ma przy żadnej normie.
 */
export function isUniform(compliance: DashboardCompliance): boolean {
  return compliance.norms.length > 0 && compliance.norms.every((norm) => norm.rate === compliance.rate);
}

function RateBar({ rate }: { rate: number | null }) {
  return (
    <span className="mt-auto flex w-full items-center gap-2 pt-2">
      <span className="h-1.5 flex-1 rounded-full bg-border" aria-hidden="true">
        {rate !== null && rate > 0 && <span data-bar className={`block h-1.5 rounded-full ${coverageBarClass(rate)}`} style={{ width: `${Math.max(rate, 3)}%` }} />}
      </span>
      {rate === null ? (
        <span className="text-xs font-bold text-muted">
          <span aria-hidden="true">-</span>
          <span className="sr-only">brak danych</span>
        </span>
      ) : (
        <span className="text-xs font-bold text-ink-2 [font-variant-numeric:tabular-nums]">{`${rate}%`}</span>
      )}
    </span>
  );
}

/**
 * Szkolenie kierownictwa w panelu NIS2 (D-241): „Kierownictwo: X z Y osób ma ukończoną ścieżkę NIS2 dla zarządu (nazwa)”; bez wskazanej
 * ścieżki albo bez oznaczonego kierownictwa - wskazówka z odnośnikiem (te same teksty co w grupach ryzyka).
 */
function ManagementLine({ management }: { management: ManagementCoverage }) {
  const { boardPath } = management;
  if (boardPath === null || management.people === 0) {
    const setup = boardPath === null ? MANAGEMENT_SETUP.NO_BOARD_PATH : MANAGEMENT_SETUP.NO_MANAGEMENT;
    return (
      <p className="mt-1 text-sm text-ink-2">
        Szkolenie kierownictwa:{' '}
        <Link href={setup.href} className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
          {setup.text}
        </Link>
        .
      </p>
    );
  }
  return (
    <p className="mt-1 text-sm font-semibold text-ink" data-management-line>
      {managementSummary(management.completed, management.people, boardPath.name)}
    </p>
  );
}

export default function ComplianceCard({ compliance }: { compliance: DashboardCompliance | null }) {
  const [selected, setSelected] = useState<ComplianceNormCode>('NIS2');
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const norm = NORM_BY_CODE[selected];

  // Wzorzec zakładek WAI-ARIA z automatyczną aktywacją: strzałki (w obu osiach - siatka kafelków), Home i End przenoszą fokus i wybór.
  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = NORMS.findIndex((item) => item.code === selected);
    const last = NORMS.length - 1;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? (current + 1) % NORMS.length
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? (current - 1 + NORMS.length) % NORMS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    setSelected(NORMS[next].code);
    tabs.current[next]?.focus();
  };
  const rateOf = (code: ComplianceNormCode) => compliance?.norms.find((row) => row.code === code)?.rate ?? null;
  // Ten sam zakres (dziś zawsze) i ten sam wynik każdej normy (D-281): jeden pasek nad listą norm zamiast identycznych pasków w kafelkach.
  const uniform = compliance !== null && isUniform(compliance);

  return (
    <Card role="region" aria-labelledby="compliance-heading" className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck size={20} className="mt-0.5 text-accent" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-1.5">
              <h2 id="compliance-heading" className="text-lg font-bold tracking-[-0.01em]">
                Zgodność i audyt
              </h2>
              {compliance && (
                <InfoTip label="Jak liczymy pasek zgodności" icon>
                  Pasek to odsetek aktywnych osób ({compliance.scopePeople}) z ukończonymi wszystkimi obowiązkowymi szkoleniami. Osoba bez
                  obowiązkowego szkolenia nie jest liczona jako przeszkolona. {SAME_SCOPE_NOTE} {NIS2_BAR_NOTE}
                </InfoTip>
              )}
            </div>
            <p className="text-xs text-muted">Dowody szkoleń gotowe do pokazania audytorowi</p>
          </div>
        </div>
        <ButtonLink href="/dashboard/evidence" variant="secondary" size="sm" icon={<FileText size={16} strokeWidth={2.2} aria-hidden="true" />}>
          Pobierz pakiet dowodów
        </ButtonLink>
      </div>

      {compliance === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać danych o szkoleniach wymaganych. Odśwież stronę za chwilę.</p>
      ) : (
        <>
          {/* Kafelki u góry, panel szczegółów pod nimi (w karcie na pół szerokości panel z boku byłby za wąski do czytania). */}
          <div className="flex flex-col gap-3">
            {uniform && (
              <div className="flex flex-col gap-1.5 rounded-btn border border-border bg-raised p-4" data-single-bar>
                <p className="text-sm font-semibold">
                  {compliance.rate === null
                    ? 'Pasek pojawi się, gdy w organizacji będą aktywne osoby.'
                    : `Wszystkie normy: ${compliance.covered} z ${compliance.scopePeople} ${plural(compliance.scopePeople, 'osoby', 'osób', 'osób')} ma ukończone obowiązkowe szkolenia`}
                </p>
                <RateBar rate={compliance.rate} />
              </div>
            )}
            <div
              className={uniform ? 'grid gap-2 sm:grid-cols-2 xl:grid-cols-3' : 'grid grid-cols-2 gap-2 sm:grid-cols-3'}
              role="tablist"
              aria-label="Normy i regulacje"
              onKeyDown={onTabKeyDown}
            >
              {NORMS.map((item, index) => {
                const active = item.code === selected;
                return (
                  <button
                    key={item.code}
                    ref={(element) => {
                      tabs.current[index] = element;
                    }}
                    id={tabId(item.code)}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls={DETAIL_ID}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setSelected(item.code)}
                    className={`flex min-w-0 text-left transition-colors ${FOCUS_RING} ${
                      uniform ? 'items-center gap-2.5 rounded-btn border px-3 py-2.5' : 'min-h-[6.75rem] flex-col items-start gap-1 rounded-btn border p-3'
                    } ${active ? 'border-accent bg-accent-soft' : 'border-border bg-raised hover:border-border-strong'}`}
                  >
                    <span className="shrink-0 rounded bg-paper px-1.5 py-0.5 text-xs font-bold text-lilac">{item.tag}</span>
                    {uniform ? (
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-bold leading-tight">{item.name}</span>
                        <span className="block text-xs text-muted">{item.reference}</span>
                      </span>
                    ) : (
                      <>
                        <span className="break-words text-sm font-bold leading-tight">{item.name}</span>
                        <span className="text-xs text-muted">{item.reference}</span>
                        <RateBar rate={rateOf(item.code)} />
                      </>
                    )}
                  </button>
                );
              })}
              {/* Zapowiedź (nie zakładka) - ukryta przed czytnikiem w liście zakładek, ten sam tekst niżej jako sr-only. */}
              <div
                aria-hidden="true"
                className={`flex min-w-0 flex-col justify-center gap-1 rounded-btn border border-dashed border-border text-left ${uniform ? 'px-3 py-2.5' : 'min-h-[6.75rem] p-3'}`}
              >
                <span className="text-sm font-semibold text-ink-2">Wybierz normy firmy</span>
                <span className="text-xs text-muted">wkrótce w Ustawieniach</span>
              </div>
            </div>
            <p className="sr-only">Wybór norm firmy - wkrótce w Ustawieniach.</p>

            <div
              id={DETAIL_ID}
              role="tabpanel"
              aria-labelledby={tabId(selected)}
              tabIndex={0}
              className={`flex min-w-0 flex-col gap-3 rounded-btn border border-border bg-raised p-4 ${FOCUS_RING}`}
            >
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h3 id="compliance-detail-title" className="text-base font-bold">
                  {norm.title}
                </h3>
                <span className="rounded bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent-ink">{norm.tagLong}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex gap-2.5">
                  <FileText size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-bold text-muted">Czego wymaga</p>
                    <p className="text-sm text-ink-2">{norm.requires}</p>
                  </div>
                </div>
                <div className="flex gap-2.5">
                  <CheckSquare size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-bold text-muted">Co masz w Unfooly</p>
                    <p className="text-sm text-ink-2">{IN_UNFOOLY}</p>
                    {norm.note && <p className="mt-1 text-sm text-ink-2">{norm.note}</p>}
                    {selected === 'NIS2' && <ManagementLine management={compliance.management} />}
                  </div>
                </div>
              </div>
              {!uniform && (
                <p className="border-t border-border pt-3 text-xs text-muted">
                  {compliance.rate === null
                    ? 'Pasek pojawi się, gdy w organizacji będą aktywne osoby.'
                    : `Pasek: ${compliance.rate}% osób (${compliance.covered} z ${compliance.scopePeople}) ma ukończone wszystkie obowiązkowe szkolenia.`}
                </p>
              )}
            </div>
          </div>
          {/* Dymek „i” nie drukuje się (print:hidden) - raport dla audytora musi mieć metodykę paska, więc na wydruku ten sam tekst wprost. */}
          <p className="hidden text-xs text-muted print:block" data-print-method>
            Pasek to odsetek aktywnych osób ({compliance.scopePeople}) z ukończonymi wszystkimi obowiązkowymi szkoleniami. Osoba bez obowiązkowego
            szkolenia nie jest liczona jako przeszkolona. {SAME_SCOPE_NOTE} {NIS2_BAR_NOTE}
          </p>
        </>
      )}
    </Card>
  );
}
