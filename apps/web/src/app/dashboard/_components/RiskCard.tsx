import type { ReactNode } from 'react';
import { FOCUS_RING } from '@/components/ui/Button';
import type { RiskOverview } from '@/lib/dashboard-types';
import Gauge from './Gauge';
import { RISK_BANDS, riskTone, TONE_CHIP, TONE_FILL, TONE_TRACK } from './tone';
import { formatMonthLabel, formatMonthShort } from '@/lib/datetime';
import DashCard, { Bar, CARD_LINK } from './DashCard';
import RiskPeople from './RiskPeople';
import { LEVEL_LABEL } from './risk-labels';
import { monthlyRisk } from './risk-trend';

// Karta „Ryzyko ludzkie” wg makiety `dashboard-pelny` (D-299, wzór wskaźnika D-228): po lewej zegar z wynikiem 0-100 (wyżej = gorzej) i
// poziomem, pasma w kolorach ocen; po prawej składowe Szkolenia / Phishing / Zgłaszanie z paskami i trend dwóch ostatnich miesięcy; na dole
// „Osoby najbardziej narażone”. „Zgłaszanie” to 100 minus zgłaszalność - pokazujemy je osobno, choć we wzorze wchodzi do phishingu.

// Siatka wiersza składowej: etykieta, pasek, liczba. W karcie połączonej (D-314) kolumna jest węższa - etykieta ma stałe 92 px, pasek
// bierze resztę (inaczej pasek 150 px zjadał etykietę i tekst nachodził na pasek).
const LINE_GRID = 'grid min-h-[42px] grid-cols-[minmax(0,1fr)_minmax(80px,150px)_44px] items-center gap-3.5 text-[14.5px]';
const LINE_GRID_COMPACT = 'grid min-h-[40px] grid-cols-[92px_minmax(48px,1fr)_36px] items-center gap-3 text-sm';

function Line({ label, value, compact = false }: { label: string; value: number | null; compact?: boolean }) {
  return (
    <div className={compact ? LINE_GRID_COMPACT : LINE_GRID}>
      <span className="min-w-0">{label}</span>
      {value === null ? <span className="text-xs text-muted">brak danych</span> : <Bar value={value} tone={riskTone(value)} />}
      {/* Przy braku danych czytnik słyszy już „brak danych” z kolumny paska - kreska tylko dla oka. */}
      <b aria-hidden={value === null ? true : undefined} className="text-right font-extrabold [font-variant-numeric:tabular-nums]">{value ?? '–'}</b>
    </div>
  );
}

/** „Jak liczymy?” - rozwijane objaśnienie wskaźnika w nagłówku karty ryzyka (także połączonej karty D-314). */
export function RiskHowWeCount({ risk }: { risk: RiskOverview }) {
  return (
    <details className="relative">
      <summary className={`${CARD_LINK} cursor-pointer list-none ${FOCUS_RING}`}>Jak liczymy?</summary>
      <p className="absolute right-0 top-full z-30 mt-2 w-[min(420px,calc(100vw-48px))] rounded-card bg-surface p-4 text-[13px] leading-snug text-ink shadow-[0_8px_24px_-12px_rgba(22,17,30,0.35)] ring-1 ring-border">
        0 to brak widocznego ryzyka, 100 najwyższe. Szkolenia: udział nieukończonych szkoleń obowiązkowych (zaległe liczą się półtora raza).
        Phishing: kliknięcia i wpisane dane z symulacji z ostatnich {risk.phishingWindowDays} dni, pomniejszone o zgłoszenia. Phishing waży
        60%, szkolenia 40%. „Zgłaszanie” to 100 minus odsetek zgłoszonych symulacji - pokazujemy je osobno, a we wzorze jest częścią phishingu.
        Phishing i zgłaszanie liczymy z ostatnich {risk.phishingWindowDays} dni, niezależnie od wybranego okresu. Punkt trendu to wynik na
        koniec miesiąca (wynik zapisujemy raz na dobę), a bieżący miesiąc to wynik na dziś - ten sam co wyżej. Działy mniejsze niż {risk.minDepartmentSize} osób pokazujemy razem, żeby wynik nie
        wskazywał konkretnych ludzi.
      </p>
    </details>
  );
}

export default function RiskCard({ risk, today }: { risk: RiskOverview; today: string }) {
  return (
    <DashCard title="Ryzyko ludzkie" titleId="risk-heading" action={<RiskHowWeCount risk={risk} />}>
      <RiskSummary risk={risk} today={today} />
    </DashCard>
  );
}

/**
 * Treść karty ryzyka bez ramki: zegar, składowe z trendem i „Osoby najbardziej narażone”. `compact` (połączona karta D-314) - węższa
 * kolumna zegara (190 px), żeby obok zmieścił się wykres postępu.
 */
export function RiskSummary({ risk, today, compact = false }: { risk: RiskOverview; today: string; compact?: boolean }) {
  const { organization } = risk;
  const reporting = organization.reportRate === undefined || organization.reportRate === null ? null : Math.round(100 - organization.reportRate);
  // Trend: dwa ostatnie miesiące z wynikiem (stan na koniec miesiąca, bieżący = dziś; D-305) - słupki i podpis „lis 86, gru 43”,
  // liczba = ostatni miesiąc, czyli ten sam wynik co w zegarze. Bez wyniku na dziś bieżący miesiąc nie bierze starszego zapisu z miesiąca
  // (zegar „Za mało danych” obok „gru 70” byłby tym samym rozjazdem).
  const currentMonth = today.slice(0, 7);
  const lastMonths = monthlyRisk(risk.history ?? [], today)
    .filter((point) => point.score !== null && (organization.score !== null || point.month !== currentMonth))
    .slice(-2) as { month: string; score: number }[];

  return (
    <>
      <div className={`grid gap-6 ${compact ? 'sm:grid-cols-[minmax(0,190px)_minmax(0,1fr)] sm:gap-6' : 'sm:grid-cols-[minmax(0,230px)_minmax(0,1fr)] sm:gap-[34px]'}`}>
        <div>
          {organization.score === null ? (
            <p className="text-sm text-muted">
              Za mało danych. Wskaźnik pojawi się po przypisaniu szkoleń obowiązkowych albo po pierwszej kampanii phishingowej.
            </p>
          ) : (
            // Zegar (D-299): pasma poziomów jak w API (D-228) - poniżej 34 niskie (zieleń), 34-66 średnie (pomarańcz), od 67 wysokie (czerwień).
            <Gauge value={organization.score} bands={RISK_BANDS} size={compact ? 190 : 220} ends>
              <span className="block text-[46px] font-extrabold leading-none tracking-[-0.03em] [font-variant-numeric:tabular-nums]">
                {organization.score}
                <span className="text-base font-semibold tracking-normal text-muted">/100</span>
              </span>
              {organization.level && (
                <span className={`mt-2 inline-block rounded-md px-2.5 py-1 text-[12.5px] font-bold ${TONE_CHIP[riskTone(organization.score)]}`}>
                  {LEVEL_LABEL[organization.level]}
                </span>
              )}
            </Gauge>
          )}
        </div>
        <div>
          <Line label="Szkolenia" value={organization.trainingScore} compact={compact} />
          <Line label="Phishing" value={organization.phishingScore} compact={compact} />
          <Line label="Zgłaszanie" value={reporting} compact={compact} />
          {/* Widoczny wiersz tylko dla oka - czytnik dostaje pełne zdanie niżej (bez dwukrotnego czytania trendu). */}
          <div aria-hidden="true" className={compact ? LINE_GRID_COMPACT : LINE_GRID}>
            <span className="min-w-0">
              Trend
              {lastMonths.length > 0 && (
                <span className="ml-2 text-[12.5px] text-muted">
                  {lastMonths.map((point) => `${formatMonthShort(point.month)} ${point.score}`).join(', ')}
                </span>
              )}
            </span>
            <span className="flex items-end gap-1.5" aria-hidden="true">
              {lastMonths.map((point, index) => (
                <i
                  key={point.month}
                  className={`w-5 rounded ${(index === lastMonths.length - 1 ? TONE_FILL : TONE_TRACK)[riskTone(point.score)]}`}
                  style={{ height: `${Math.max(6, Math.round((point.score / 100) * 22))}px` }}
                />
              ))}
            </span>
            <b className="text-right font-extrabold [font-variant-numeric:tabular-nums]">{lastMonths.at(-1)?.score ?? '–'}</b>
          </div>
          <p className="sr-only">
            {lastMonths.length === 0
              ? 'Trend: brak danych.'
              : `Trend, wynik na koniec miesiąca: ${lastMonths.map((point) => `${formatMonthLabel(point.month)} ${point.score} na 100`).join(', ')}.`}
          </p>
        </div>
      </div>
      <RiskPeople />
    </>
  );
}

/**
 * Połączona karta „Ryzyko ludzkie & Postęp szkoleń” (D-314, makieta „new desig” Przegląd): po lewej zegar ze składowymi, po prawej (od 2xl,
 * niżej pod spodem) wykres postępu szkoleń obowiązkowych z linią celu, oddzielony pionową linią. Brak danych - komunikat w swojej części,
 * druga część działa.
 */
export function RiskProgressCard({
  risk,
  today,
  trainingChart,
}: {
  risk: RiskOverview | null;
  today: string;
  /** Wykres postępu (`<TrainingProgressChart embedded />`, komponent kliencki) albo komunikat o błędzie. */
  trainingChart: ReactNode;
}) {
  return (
    <DashCard title="Ryzyko ludzkie & Postęp szkoleń" titleId="risk-heading" action={risk ? <RiskHowWeCount risk={risk} /> : undefined}>
      {/* Obok siebie dopiero od 1800 px okna: karta ma ~60% treści, a zegar ze składowymi potrzebuje ~450 px. Niżej - wykres pod spodem. */}
      <div className="grid gap-6 min-[1800px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] min-[1800px]:gap-0">
        <div className="min-w-0 min-[1800px]:pr-6">
          {risk ? (
            <RiskSummary risk={risk} today={today} compact />
          ) : (
            <p role="alert" className="text-sm text-muted">
              Nie udało się wczytać wskaźnika ryzyka. Odśwież stronę za chwilę.
            </p>
          )}
        </div>
        <div className="min-w-0 border-t border-border pt-6 min-[1800px]:border-l min-[1800px]:border-t-0 min-[1800px]:pl-6 min-[1800px]:pt-0">{trainingChart}</div>
      </div>
    </DashCard>
  );
}
