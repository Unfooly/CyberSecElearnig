import type { ReactNode } from 'react';
import { FOCUS_RING } from '@/components/ui/Button';
import type { RiskOverview } from '@/lib/dashboard-types';
import Gauge from './Gauge';
import { RISK_BANDS, riskTone, TONE_CHIP, TONE_FILL, TONE_TRACK } from './tone';
import { formatMonthLabel, formatMonthShort } from '@/lib/datetime';
import DashCard, { Bar, CARD_LINK } from './DashCard';
import RiskPeople, { RiskPeopleLink, RiskPeopleResults, RiskPeopleScope } from './RiskPeople';
import { LEVEL_LABEL } from './risk-labels';
import { monthlyRisk } from './risk-trend';

// Karta „Ryzyko ludzkie” wg makiety `dashboard-pelny` (D-299, wzór wskaźnika D-228): po lewej zegar z wynikiem 0-100 (wyżej = gorzej) i
// poziomem, pasma w kolorach ocen; po prawej składowe Szkolenia / Phishing / Zgłaszanie z paskami i trend dwóch ostatnich miesięcy; na dole
// „Osoby najbardziej narażone”. „Zgłaszanie” to 100 minus zgłaszalność - pokazujemy je osobno, choć we wzorze wchodzi do phishingu.
// Samodzielna karta jest dziś tylko w podglądzie na stronie głównej; dashboard używa karty połączonej z postępem szkoleń (niżej).

const LINE_GRID = 'grid min-h-[42px] grid-cols-[minmax(0,1fr)_minmax(80px,150px)_44px] items-center gap-3.5 text-[14.5px]';

function Line({ label, value }: { label: string; value: number | null }) {
  return (
    <div className={LINE_GRID}>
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

/** „Zgłaszanie” = 100 minus zgłaszalność (null bez danych). */
function reportingScore(risk: RiskOverview): number | null {
  const rate = risk.organization.reportRate;
  return rate === undefined || rate === null ? null : Math.round(100 - rate);
}

/**
 * Trend: dwa ostatnie miesiące z wynikiem (stan na koniec miesiąca, bieżący = dziś; D-305), ostatni = ten sam wynik co w zegarze. Bez
 * wyniku na dziś bieżący miesiąc nie bierze starszego zapisu z miesiąca (zegar „Za mało danych” obok „gru 70” byłby tym samym rozjazdem).
 */
function lastRiskMonths(risk: RiskOverview, today: string): { month: string; score: number }[] {
  const currentMonth = today.slice(0, 7);
  return monthlyRisk(risk.history ?? [], today)
    .filter((point) => point.score !== null && (risk.organization.score !== null || point.month !== currentMonth))
    .slice(-2) as { month: string; score: number }[];
}

function TrendSentence({ months }: { months: { month: string; score: number }[] }) {
  return (
    <p className="sr-only">
      {months.length === 0
        ? 'Trend: brak danych.'
        : `Trend, wynik na koniec miesiąca: ${months.map((point) => `${formatMonthLabel(point.month)} ${point.score} na 100`).join(', ')}.`}
    </p>
  );
}

function NoScore() {
  return (
    <p className="text-sm text-muted">
      Za mało danych. Wskaźnik pojawi się po przypisaniu szkoleń obowiązkowych albo po pierwszej kampanii phishingowej.
    </p>
  );
}

/** Treść samodzielnej karty ryzyka bez ramki: zegar w pasmach, składowe z paskami i trendem, „Osoby najbardziej narażone”. */
export function RiskSummary({ risk, today }: { risk: RiskOverview; today: string }) {
  const { organization } = risk;
  const lastMonths = lastRiskMonths(risk, today);

  return (
    <>
      <div className="grid gap-6 sm:grid-cols-[minmax(0,230px)_minmax(0,1fr)] sm:gap-[34px]">
        <div>
          {organization.score === null ? (
            <NoScore />
          ) : (
            // Zegar (D-299): pasma poziomów jak w API (D-228) - poniżej 34 niskie (zieleń), 34-66 średnie (pomarańcz), od 67 wysokie (czerwień).
            <Gauge value={organization.score} bands={RISK_BANDS} size={220} ends>
              <ScoreLabel score={organization.score} level={organization.level} />
            </Gauge>
          )}
        </div>
        <div>
          <Line label="Szkolenia" value={organization.trainingScore} />
          <Line label="Phishing" value={organization.phishingScore} />
          <Line label="Zgłaszanie" value={reportingScore(risk)} />
          {/* Widoczny wiersz tylko dla oka - czytnik dostaje pełne zdanie niżej (bez dwukrotnego czytania trendu). */}
          <div aria-hidden="true" className={LINE_GRID}>
            <span className="min-w-0">
              Trend
              {lastMonths.length > 0 && (
                <span className="ml-2 text-[13px] text-muted">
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
          <TrendSentence months={lastMonths} />
        </div>
      </div>
      <RiskPeople />
    </>
  );
}

function ScoreLabel({ score, level, size = 'lg' }: { score: number; level: RiskOverview['organization']['level']; size?: 'lg' | 'md' }) {
  return (
    <>
      <span
        className={`block font-extrabold leading-none tracking-[-0.03em] [font-variant-numeric:tabular-nums] ${size === 'lg' ? 'text-[46px]' : 'text-[40px]'}`}
      >
        {score}
        <span className="text-base font-semibold tracking-normal text-muted">/100</span>
      </span>
      {level && (
        <span className={`mt-2 inline-block rounded-md px-2.5 py-1 text-[12.5px] font-bold ${TONE_CHIP[riskTone(score)]}`}>{LEVEL_LABEL[level]}</span>
      )}
    </>
  );
}

/** Składowa w karcie połączonej (makieta 1:1): nazwa po lewej, liczba po prawej, bez paska. */
function PlainLine({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex min-h-[42px] items-center justify-between gap-3 text-sm" data-risk-line={label}>
      <span className="min-w-0">{label}</span>
      {value === null ? (
        <span className="text-xs text-muted">brak danych</span>
      ) : (
        <b className="font-extrabold [font-variant-numeric:tabular-nums]">{value}</b>
      )}
    </div>
  );
}

/**
 * Połączona karta „Ryzyko ludzkie & Postęp szkoleń” (D-314, makieta „new desig” Przegląd 1:1): zegar wypełniony do wyniku w kolorze
 * poziomu, obok składowe (nazwa i liczba), krótki trend dwóch miesięcy i „Osoby najbardziej narażone →”; od 1400 px okna po prawej, za
 * pionową linią, wykres postępu szkoleń obowiązkowych z linią celu (niżej - pod spodem). Lista osób rozwija się pod całą kartą. Brak danych -
 * komunikat w swojej części, druga część działa.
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
  const lastMonths = risk ? lastRiskMonths(risk, today) : [];
  return (
    <DashCard title="Ryzyko ludzkie & Postęp szkoleń" titleId="risk-heading" action={risk ? <RiskHowWeCount risk={risk} /> : undefined}>
      <RiskPeopleScope>
        <div className="grid flex-1 gap-6 min-[1400px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] min-[1400px]:gap-0">
          <div className="min-w-0 min-[1400px]:pr-6">
            {risk === null ? (
              <p role="alert" className="text-sm text-muted">
                Nie udało się wczytać wskaźnika ryzyka. Odśwież stronę za chwilę.
              </p>
            ) : (
              <div className="grid items-center gap-x-5 gap-y-4 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
                <div>
                  {risk.organization.score === null ? (
                    <NoScore />
                  ) : (
                    <Gauge value={risk.organization.score} bands={RISK_BANDS} fill={riskTone(risk.organization.score)} size={180} ends>
                      <ScoreLabel score={risk.organization.score} level={risk.organization.level} size="md" />
                    </Gauge>
                  )}
                </div>
                <div className="min-w-0">
                  <PlainLine label="Szkolenia" value={risk.organization.trainingScore} />
                  <PlainLine label="Phishing" value={risk.organization.phishingScore} />
                  <PlainLine label="Zgłaszanie" value={reportingScore(risk)} />
                  {lastMonths.length > 0 && (
                    <p aria-hidden="true" className="text-xs leading-relaxed text-muted">
                      Trend: {lastMonths.map((point) => `${formatMonthShort(point.month)} ${point.score}`).join(', ')}
                    </p>
                  )}
                  <TrendSentence months={lastMonths} />
                </div>
                {/* Pod zegarem i składowymi na całą szerokość - w kolumnie składowych (~140 px przy 1440 px okna) łamał się na 3 linie. */}
                <div className="print:hidden sm:col-span-2">
                  <RiskPeopleLink />
                </div>
              </div>
            )}
          </div>
          <div className="min-w-0 border-t border-border pt-6 min-[1400px]:border-l min-[1400px]:border-t-0 min-[1400px]:pl-6 min-[1400px]:pt-0">
            {trainingChart}
          </div>
        </div>
        <RiskPeopleResults />
      </RiskPeopleScope>
    </DashCard>
  );
}
