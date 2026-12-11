import { FOCUS_RING } from '@/components/ui/Button';
import type { RiskLevel, RiskOverview } from '@/lib/dashboard-types';
import { formatMonthLabel, formatMonthShort } from '@/lib/datetime';
import DashCard, { Bar, CARD_LINK } from './DashCard';
import RiskPeople from './RiskPeople';
import { LEVEL_LABEL } from './risk-labels';
import { monthlyRisk } from './risk-trend';

// Karta „Ryzyko ludzkie” wg makiety `dashboard-pelny` (D-299, wzór wskaźnika D-228): po lewej wynik 0-100 (wyżej = gorzej), poziom i skala
// 0-34-67-100 ze znacznikiem; po prawej składowe Szkolenia / Phishing / Zgłaszanie z paskami i trend dwóch ostatnich miesięcy; na dole
// „Osoby najbardziej narażone”. „Zgłaszanie” to 100 minus zgłaszalność - pokazujemy je osobno, choć we wzorze wchodzi do phishingu.

const SEGMENTS: { level: RiskLevel; from: number; to: number }[] = [
  { level: 'LOW', from: 0, to: 34 },
  { level: 'MEDIUM', from: 34, to: 67 },
  { level: 'HIGH', from: 67, to: 100 },
];

function Line({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="grid min-h-[42px] grid-cols-[minmax(0,1fr)_minmax(80px,150px)_44px] items-center gap-3.5 text-[14.5px]">
      <span className="min-w-0">{label}</span>
      {value === null ? <span className="text-xs text-muted">brak danych</span> : <Bar value={value} />}
      {/* Przy braku danych czytnik słyszy już „brak danych” z kolumny paska - kreska tylko dla oka. */}
      <b aria-hidden={value === null ? true : undefined} className="text-right font-extrabold [font-variant-numeric:tabular-nums]">{value ?? '–'}</b>
    </div>
  );
}

export default function RiskCard({ risk, today }: { risk: RiskOverview; today: string }) {
  const { organization } = risk;
  const reporting = organization.reportRate === undefined || organization.reportRate === null ? null : Math.round(100 - organization.reportRate);
  // Trend: dwa ostatnie miesiące z wynikiem (średnia miesięczna) - słupki i podpis „lis 83, gru 70”, liczba = ostatni miesiąc.
  const lastMonths = monthlyRisk(risk.history ?? [], today)
    .filter((point) => point.score !== null)
    .slice(-2) as { month: string; score: number }[];

  const howWeCount = (
    <details className="relative">
      <summary className={`${CARD_LINK} cursor-pointer list-none ${FOCUS_RING}`}>Jak liczymy?</summary>
      <p className="absolute right-0 top-full z-30 mt-2 w-[min(420px,calc(100vw-48px))] rounded-card bg-surface p-4 text-[13px] leading-snug text-ink shadow-[0_8px_24px_-12px_rgba(22,17,30,0.35)] ring-1 ring-border">
        0 to brak widocznego ryzyka, 100 najwyższe. Szkolenia: udział nieukończonych szkoleń obowiązkowych (zaległe liczą się półtora raza).
        Phishing: kliknięcia i wpisane dane z symulacji z ostatnich {risk.phishingWindowDays} dni, pomniejszone o zgłoszenia. Phishing waży
        60%, szkolenia 40%. „Zgłaszanie” to 100 minus odsetek zgłoszonych symulacji - pokazujemy je osobno, a we wzorze jest częścią phishingu.
        Phishing i zgłaszanie liczymy z ostatnich {risk.phishingWindowDays} dni, niezależnie od wybranego okresu. Trend to średnia wyniku w
        miesiącu, więc może różnić się od wyniku na dziś. Działy mniejsze niż {risk.minDepartmentSize} osób pokazujemy razem, żeby wynik nie
        wskazywał konkretnych ludzi.
      </p>
    </details>
  );

  return (
    <DashCard title="Ryzyko ludzkie" titleId="risk-heading" action={howWeCount}>
      <div className="grid gap-6 sm:grid-cols-[minmax(0,230px)_minmax(0,1fr)] sm:gap-[34px]">
        <div>
          {organization.score === null ? (
            <p className="text-sm text-muted">
              Za mało danych. Wskaźnik pojawi się po przypisaniu szkoleń obowiązkowych albo po pierwszej kampanii phishingowej.
            </p>
          ) : (
            <>
              <p className="text-[64px] font-extrabold leading-none tracking-[-0.03em] [font-variant-numeric:tabular-nums]">
                {organization.score}
                <span className="text-xl font-semibold tracking-normal text-muted">/100</span>
              </p>
              {organization.level && (
                <span className="mt-2 inline-block rounded-md bg-accent-soft px-2.5 py-1 text-[12.5px] font-bold text-accent-ink">
                  {LEVEL_LABEL[organization.level]}
                </span>
              )}
              {/* Skala poziomów jak w API (D-228): poniżej 34 niskie, 34-66 średnie, od 67 wysokie; znacznik na bieżącym wyniku. */}
              <div className="relative mb-1.5 mt-[18px] flex h-2 gap-1" aria-hidden="true">
                {SEGMENTS.map((segment) => (
                  <i
                    key={segment.level}
                    className={`rounded-full ${segment.level === organization.level ? 'bg-accent' : 'bg-accent/20'}`}
                    style={{ flex: segment.to - segment.from }}
                  />
                ))}
                <u className="absolute -top-[5px] h-[18px] w-[3px] -translate-x-1/2 rounded-sm bg-ink" style={{ left: `${organization.score}%` }} />
              </div>
              <div className="flex justify-between text-[11.5px] text-muted" aria-hidden="true">
                <span>0</span>
                <span>34</span>
                <span>67</span>
                <span>100</span>
              </div>
            </>
          )}
        </div>
        <div>
          <Line label="Szkolenia" value={organization.trainingScore} />
          <Line label="Phishing" value={organization.phishingScore} />
          <Line label="Zgłaszanie" value={reporting} />
          {/* Widoczny wiersz tylko dla oka - czytnik dostaje pełne zdanie niżej (bez dwukrotnego czytania trendu). */}
          <div aria-hidden="true" className="grid min-h-[42px] grid-cols-[minmax(0,1fr)_minmax(80px,150px)_44px] items-center gap-3.5 text-[14.5px]">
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
                  className={`w-5 rounded ${index === lastMonths.length - 1 ? 'bg-accent' : 'bg-accent/20'}`}
                  style={{ height: `${Math.max(6, Math.round((point.score / 100) * 22))}px` }}
                />
              ))}
            </span>
            <b className="text-right font-extrabold [font-variant-numeric:tabular-nums]">{lastMonths.at(-1)?.score ?? '–'}</b>
          </div>
          <p className="sr-only">
            {lastMonths.length === 0
              ? 'Trend: brak danych.'
              : `Trend, średnia miesięczna: ${lastMonths.map((point) => `${formatMonthLabel(point.month)} ${point.score} na 100`).join(', ')}.`}
          </p>
        </div>
      </div>
      <RiskPeople />
    </DashCard>
  );
}
