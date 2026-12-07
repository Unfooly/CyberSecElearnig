import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import CategoryBar from '@/components/charts/CategoryBar';
import { plural } from '@/lib/plural';
import type { RiskOverview } from '@/lib/dashboard-types';
import { LEVEL_SHORT, LEVEL_TONE } from '../risk-labels';
import { monthlyRisk, RISK_TARGET } from '../risk-trend';
import SparkAreaChart from '@/components/charts/SparkAreaChart';
import { formatMonthLabel } from '@/lib/datetime';
import InfoTip from '../InfoTip';
import { pct } from './overview-format';

// „Ryzyko ludzkie” na Przeglądzie (przebudowa 2026-12-07, makieta `dashboard-przeglad`): wynik 0-100, strefa, ile brakuje do niskiego ryzyka,
// pasek stref ze znacznikiem i trzy składowe z liczbą, którą rozumie zarząd („68% ukończyło”). Składowa w strefie wysokiej ma czerwony obrys.
// Trend dopiero od dwóch pełnych miesięcy danych - wcześniej jedno zdanie (wykres z jednym punktem nic nie mówi).

const HIGH_FROM = 67;

/** Pełne miesiące (przed bieżącym) z wynikiem - od dwóch pokazujemy trend, od pierwszego miesiąca z danymi. */
export function riskTrendPoints(history: RiskOverview['history'], today: string) {
  const points = monthlyRisk(history ?? [], today);
  const currentMonth = today.slice(0, 7);
  const fullMonths = points.filter((point) => point.month < currentMonth && point.score !== null).length;
  if (fullMonths < 2) return null;
  const first = points.findIndex((point) => point.score !== null);
  return points.slice(first);
}

function Component({ label, score, caption }: { label: string; score: number | null; caption: string | null }) {
  const high = score !== null && score >= HIGH_FROM;
  return (
    <div className={`min-w-0 rounded-btn border px-3 py-2 ${high ? 'border-danger' : 'border-border'}`}>
      <span className="block text-xs text-muted">{label}</span>
      {score === null ? (
        <span className="mt-1 block text-xs text-muted">brak danych</span>
      ) : (
        <>
          <span className={`block text-lg font-extrabold leading-tight [font-variant-numeric:tabular-nums] ${high ? 'text-danger-ink' : ''}`}>
            {score}
            <span className="sr-only"> na 100{high ? ', strefa wysokiego ryzyka' : ''}</span>
          </span>
          {caption && <span className="block text-xs text-muted">{caption}</span>}
        </>
      )}
    </div>
  );
}

export default function OverviewRiskCard({ risk, today }: { risk: RiskOverview | null; today: string }) {
  const organization = risk?.organization;
  const reportRate = organization?.reportRate ?? null;
  const reporting = reportRate === null ? null : Math.round(100 - reportRate);
  const trend = risk ? riskTrendPoints(risk.history, today) : null;
  const toLow = organization?.score != null ? organization.score - RISK_TARGET : null;

  return (
    <Card role="region" aria-labelledby="overview-risk-heading" className="flex min-w-0 flex-col gap-2.5 p-5">
      <div className="flex items-center gap-2.5">
        <h2 id="overview-risk-heading" className="text-base font-extrabold">
          Ryzyko ludzkie
        </h2>
        {organization?.level && <Pill tone={LEVEL_TONE[organization.level]}>{LEVEL_SHORT[organization.level]}</Pill>}
        {risk && (
          <span className="ml-auto">
            <InfoTip label="Jak liczymy">
              0 to brak widocznego ryzyka, 100 najwyższe; poniżej {RISK_TARGET + 1} ryzyko jest niskie, od {HIGH_FROM} wysokie. Szkolenia: udział
              nieukończonych szkoleń obowiązkowych (zaległe liczą się półtora raza). Phishing: kliknięcia i wpisane dane z symulacji z ostatnich{' '}
              {risk.phishingWindowDays} dni, pomniejszone o zgłoszenia. Phishing waży 60%, szkolenia 40%. Zgłaszanie to 100 minus odsetek
              zgłoszonych symulacji; we wzorze jest częścią phishingu. Phishing i zgłaszanie liczymy zawsze z ostatnich {risk.phishingWindowDays}{' '}
              dni, niezależnie od wybranego okresu.
            </InfoTip>
          </span>
        )}
      </div>

      {risk === null || organization === undefined ? (
        <p role="alert" className="text-sm text-muted">
          Nie udało się wczytać wskaźnika ryzyka. Odśwież stronę za chwilę.
        </p>
      ) : organization.score === null ? (
        <p className="text-sm text-muted">Wskaźnik pojawi się po przypisaniu szkoleń obowiązkowych albo po pierwszej kampanii phishingowej.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-x-3.5 gap-y-1">
            <p className="text-[56px] font-extrabold leading-none tracking-[-0.04em] [font-variant-numeric:tabular-nums]">
              {organization.score}
              <span className="sr-only"> na 100</span>
            </p>
            <p className="pb-1.5 text-sm text-muted">
              <span aria-hidden="true">na 100. </span>
              {toLow !== null && toLow > 0 ? (
                <>
                  Do niskiego ryzyka brakuje{' '}
                  <b className="text-ink">
                    {toLow} {plural(toLow, 'punktu', 'punktów', 'punktów')}
                  </b>
                  .
                </>
              ) : (
                'Jesteś w strefie niskiego ryzyka.'
              )}
            </p>
          </div>
          <CategoryBar
            segments={[
              { from: 0, className: 'bg-success', label: '0 niskie' },
              { from: 34, className: 'bg-warning', label: '34 średnie' },
              { from: HIGH_FROM, className: 'bg-danger', label: `${HIGH_FROM} wysokie` },
            ]}
            marker={organization.score}
          />
        </>
      )}

      {organization && (
        <div className="grid grid-cols-3 gap-2.5">
          <Component
            label="Szkolenia"
            score={organization.trainingScore}
            caption={organization.completionRate != null ? `${pct(organization.completionRate)} ukończyło` : null}
          />
          <Component label="Phishing" score={organization.phishingScore} caption={organization.clickRate != null ? `${pct(organization.clickRate)} klika` : null} />
          <Component label="Zgłaszanie" score={reporting} caption={reportRate !== null ? `zgłasza ${pct(reportRate)}` : null} />
        </div>
      )}

      {organization?.score != null &&
        (trend ? (
          // Mały trend (średnie miesięczne) - pełny wykres z osiami nie mieści się na jednym ekranie Przeglądu; liczby dla czytnika w tabeli.
          <figure className="flex items-center gap-3">
            <figcaption className="shrink-0 text-xs text-muted">Trend, średnie miesięczne</figcaption>
            <SparkAreaChart values={trend.map((point) => point.score)} label="Trend wskaźnika ryzyka" className="h-6 min-w-0 flex-1" />
            <table className="sr-only">
              <caption>Wskaźnik ryzyka, średnia miesięczna</caption>
              <tbody>
                {trend.map((point) => (
                  <tr key={point.month}>
                    <th scope="row">{formatMonthLabel(point.month)}</th>
                    <td>{point.score === null ? 'brak danych' : `${point.score} na 100`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </figure>
        ) : (
          <p className="text-xs text-muted">Trend pokażemy po drugim pełnym miesiącu danych.</p>
        ))}
    </Card>
  );
}
