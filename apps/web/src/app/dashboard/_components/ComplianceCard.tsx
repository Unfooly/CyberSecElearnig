'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { FOCUS_RING } from '@/components/ui/Button';
import DashCard, { SOFT_BUTTON } from './DashCard';
import Gauge from './Gauge';
import { SCORE_BANDS, scoreTone, TONE_TEXT } from './tone';
import { plural } from '@/lib/plural';
import type { ComplianceNormCode, DashboardCompliance, ManagementCoverage } from '@/lib/dashboard-standing-types';
import InfoTip from '@/components/ui/InfoTip';
import { COMPLIANCE_VS_COMPLETION, IN_UNFOOLY, managementSummary, NIS2_BAR_NOTE, NORM_BY_CODE, NORMS, SAME_SCOPE_NOTE } from './compliance-copy';
import { MANAGEMENT_SETUP } from './risk-groups-copy';

// „Zgodność i audyt” (D-240, układ D-299): pięć norm obok siebie z paskiem = % osób w zakresie z ukończonymi wymaganymi szkoleniami (dziś
// ten sam zakres dla każdej normy). Norma to przycisk z aria-expanded - panel „Czego wymaga” / „Co masz w Unfooly” pojawia się dopiero po
// kliknięciu (drugie kliknięcie zwija), pod nim wiersz kierownictwa. Słownictwo: „pomaga udokumentować”, „dowody szkoleń” - nigdy
// obietnica zgodności (test zakazanych sformułowań). Przycisk prowadzi do pakietu dowodów (/dashboard/evidence).

const DETAIL_ID = 'compliance-detail';
const tabId = (code: ComplianceNormCode) => `compliance-tab-${code}`;

/**
 * Wiersz kierownictwa pod normami (D-241, makieta: „Kierownictwo: brak ścieżki NIS2 → Wskaż ścieżkę”): „Kierownictwo: X z Y osób ma ukończoną
 * ścieżkę NIS2 dla zarządu (nazwa)”; bez wskazanej ścieżki albo bez oznaczonego kierownictwa - krótki stan i przycisk do miejsca, gdzie to
 * ustawić (pełna wskazówka w etykiecie przycisku).
 */
function ManagementLine({ management }: { management: ManagementCoverage }) {
  const { boardPath } = management;
  if (boardPath === null || management.people === 0) {
    const noPath = boardPath === null;
    const setup = noPath ? MANAGEMENT_SETUP.NO_BOARD_PATH : MANAGEMENT_SETUP.NO_MANAGEMENT;
    // D-314 (makieta „new desig” Zgodność): alert w karcie NIS2 - bursztynowe tło z ikoną ostrzeżenia, przycisk neutralny.
    return (
      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-warning-ink">
        <AlertTriangle aria-hidden="true" size={15} strokeWidth={2.2} className="shrink-0" />
        <p className="min-w-0 flex-1">{noPath ? 'Kierownictwo: brak ścieżki NIS2' : 'Kierownictwo: nikt nie jest oznaczony'}</p>
        <Link href={setup.href} aria-label={setup.text} className={SOFT_BUTTON}>
          {noPath ? 'Wskaż ścieżkę' : 'Oznacz kierownictwo'}
        </Link>
      </div>
    );
  }
  return (
    <p className="mt-4 border-t border-border pt-3 text-[13px] font-semibold text-ink" data-management-line>
      {managementSummary(management.completed, management.people, boardPath.name)}
    </p>
  );
}

// Wygląd wg makiety `dashboard-pelny` (D-299): karta na całą szerokość, pięć norm w kolumnach (nazwa, odwołanie, pasek, %), przycisk „Pobierz
// pakiet dowodów”, na dole wiersz kierownictwa. Szczegóły normy („Czego wymaga” / „Co masz w Unfooly”) po kliknięciu normy - przycisk
// rozwijający (aria-expanded), drugie kliknięcie zwija.
export default function ComplianceCard({ compliance }: { compliance: DashboardCompliance | null }) {
  const [selected, setSelected] = useState<ComplianceNormCode | null>(null);
  const norm = selected ? NORM_BY_CODE[selected] : null;
  const rateOf = (code: ComplianceNormCode) => compliance?.norms.find((row) => row.code === code)?.rate ?? null;

  return (
    // D-314: „Pobierz pakiet dowodów” przeniesiony do nagłówka strony (główne CTA zakładki „Zgodność i audyt”) - w karcie został dymek.
    <DashCard
      title="Status wymogów regulacyjnych"
      titleId="compliance-heading"
      action={
        <InfoTip label="Status wymogów regulacyjnych: co oznacza wskaźnik" align="right">
          {COMPLIANCE_VS_COMPLETION}
        </InfoTip>
      }
    >
      {compliance === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać danych o szkoleniach wymaganych. Odśwież stronę za chwilę.</p>
      ) : (
        <>
          {/* Pięć kart norm w jednym rzędzie od lg (makieta „new desig” Zgodność): ramka 1 px, nazwa, okrągły wskaźnik; w karcie NIS2 wiersz
              kierownictwa (alert, gdy brak ścieżki). Wybrana norma - mocniejsza ramka. */}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-label="Normy i regulacje">
            {NORMS.map((item) => {
              const active = item.code === selected;
              const rate = rateOf(item.code);
              return (
                <li
                  key={item.code}
                  className={`flex min-w-0 flex-col rounded-xl border p-4 ${active ? 'border-border-strong bg-raised' : 'border-border bg-surface'}`}
                >
                  <button
                    id={tabId(item.code)}
                    type="button"
                    aria-expanded={active}
                    aria-controls={active ? DETAIL_ID : undefined}
                    onClick={() => setSelected(active ? null : item.code)}
                    className={`-m-2 flex w-[calc(100%+16px)] min-w-0 flex-col items-center rounded-lg p-2 text-center hover:bg-raised ${FOCUS_RING}`}
                  >
                    {/* Odwołanie do przepisu tylko w szczegółach normy („Czego wymaga”) - D-313: bez drobnego tekstu pod nazwą. */}
                    {/* min-h na dwie linie tylko w 2 kolumnach (telefon) - zegary w rzędzie na tej samej wysokości. */}
                    <b className="mb-2 self-start text-left text-[15px] font-semibold">{item.name}</b>
                    {/* Zegar jak „ISO Scoring” z referencji właściciela (D-299): do 60% czerwień, 61-80% pomarańcz, od 81% zieleń. */}
                    <Gauge value={rate} bands={SCORE_BANDS} size={150}>
                      <b className={`text-[24px] font-extrabold leading-none [font-variant-numeric:tabular-nums] ${rate === null ? '' : TONE_TEXT[scoreTone(rate)]}`}>
                        {rate === null ? (
                          <>
                            <span aria-hidden="true">–</span>
                            <span className="sr-only">brak danych</span>
                          </>
                        ) : (
                          `${rate}%`
                        )}
                      </b>
                    </Gauge>
                  </button>
                  {item.code === 'NIS2' && <ManagementLine management={compliance.management} />}
                </li>
              );
            })}
          </ul>

          {norm && selected && (
            <div
              id={DETAIL_ID}
              role="region"
              aria-labelledby="compliance-detail-title"
              className="mt-5 flex min-w-0 flex-col gap-3 rounded-btn bg-raised p-4"
            >
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h3 id="compliance-detail-title" className="text-base font-bold">
                  {norm.title}
                </h3>
                <span className="rounded border border-border bg-surface px-2 py-0.5 text-xs font-semibold text-muted">{norm.tagLong}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-[13px] font-bold text-muted">Czego wymaga</p>
                  <p className="text-sm text-ink-2">{norm.requires}</p>
                </div>
                <div>
                  <p className="text-[13px] font-bold text-muted">Co masz w Unfooly</p>
                  <p className="text-sm text-ink-2">{IN_UNFOOLY}</p>
                  {norm.note && <p className="mt-1 text-sm text-ink-2">{norm.note}</p>}
                </div>
              </div>
              <p className="border-t border-border pt-3 text-xs text-muted">
                {compliance.rate === null
                  ? 'Pasek pojawi się, gdy w organizacji będą aktywne osoby.'
                  : `Pasek: ${compliance.rate}% osób (${compliance.covered} z ${compliance.scopePeople}) ma ukończone wszystkie obowiązkowe szkolenia.`}{' '}
                {selected === 'NIS2' && `${NIS2_BAR_NOTE} `}
                {SAME_SCOPE_NOTE} Zakres: {compliance.scopePeople}{' '}
                {plural(compliance.scopePeople, 'aktywna osoba', 'aktywne osoby', 'aktywnych osób')}. Osoba bez obowiązkowego szkolenia nie jest
                liczona jako przeszkolona.
              </p>
            </div>
          )}
        </>
      )}
    </DashCard>
  );
}
