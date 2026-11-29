import Link from 'next/link';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import Card from '@/components/ui/Card';
import Pill, { type PillTone } from '@/components/ui/Pill';
import { FOCUS_RING } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import type { RiskDriver, RiskLevel, RiskOverview, RiskRow } from '@/lib/dashboard-types';
import RiskTrend from './RiskTrend';

// Wskaźnik ryzyka ludzkiego na dashboardzie (D-228, krok 2): wynik organizacji z poziomem i składowymi, działy od
// najbardziej narażonych z głównym czynnikiem, do 3 podpowiedzi z odnośnikiem do miejsca, gdzie da się coś zrobić.

export const LEVEL_LABEL: Record<RiskLevel, string> = { LOW: 'Niskie ryzyko', MEDIUM: 'Średnie ryzyko', HIGH: 'Wysokie ryzyko' };
const LEVEL_TONE: Record<RiskLevel, PillTone> = { LOW: 'ok', MEDIUM: 'warn', HIGH: 'danger' };
const LEVEL_BAR: Record<RiskLevel, string> = { LOW: 'bg-success', MEDIUM: 'bg-warning', HIGH: 'bg-danger' };
const LEVEL_TEXT: Record<RiskLevel, string> = { LOW: 'text-[#17774F]', MEDIUM: 'text-[#8A5300]', HIGH: 'text-[#A8342A]' };

const formatPercent = (value: number) => `${String(value).replace('.', ',')}%`;

/** Czynnik ryzyka jako zdanie dla admina. */
export function driverText(driver: RiskDriver): string {
  switch (driver.code) {
    case 'OVERDUE':
      return `${driver.value} ${plural(driver.value, 'zaległe szkolenie', 'zaległe szkolenia', 'zaległych szkoleń')}`;
    case 'INCOMPLETE':
      return `${formatPercent(driver.value)} obowiązkowych szkoleń nieukończonych`;
    case 'CLICKS':
      return `${formatPercent(driver.value)} kliknęło w symulację phishingu`;
    case 'SUBMITS':
      return `${formatPercent(driver.value)} wpisało dane na fałszywej stronie`;
    case 'LOW_REPORTING':
      return driver.value === 0 ? 'nikt nie zgłosił symulacji jako podejrzanej' : `tylko ${formatPercent(driver.value)} zgłosiło symulację jako podejrzaną`;
  }
}

/** Co zrobić z danym czynnikiem i gdzie. */
const DRIVER_ACTION: Record<RiskDriver['code'], { text: string; href: string }> = {
  OVERDUE: { text: 'Zobacz, kto ma zaległości', href: '#status-pracownikow' },
  INCOMPLETE: { text: 'Zobacz status pracowników', href: '#status-pracownikow' },
  CLICKS: { text: 'Zobacz wyniki kampanii', href: '/dashboard/phishing/campaigns' },
  SUBMITS: { text: 'Zobacz wyniki kampanii', href: '/dashboard/phishing/campaigns' },
  LOW_REPORTING: { text: 'Zaplanuj kolejną kampanię', href: '/dashboard/phishing/campaigns/new' },
};

function ScoreGauge({ score, level }: { score: number; level: RiskLevel }) {
  // Półokrąg 0-100: długość łuku = π × r.
  const radius = 52;
  const arc = Math.PI * radius;
  return (
    <svg viewBox="0 0 128 72" className="h-[72px] w-[128px] shrink-0" aria-hidden="true">
      <path d="M12 66 A52 52 0 0 1 116 66" fill="none" className="stroke-border" strokeWidth="12" strokeLinecap="round" />
      <path
        d="M12 66 A52 52 0 0 1 116 66"
        fill="none"
        className={level === 'HIGH' ? 'stroke-danger' : level === 'MEDIUM' ? 'stroke-warning' : 'stroke-success'}
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray={`${(arc * score) / 100} ${arc}`}
      />
    </svg>
  );
}

function ScorePart({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-semibold text-muted">{label}</span>
      <span className="text-sm font-bold [font-variant-numeric:tabular-nums]">{value === null ? 'brak danych' : `${value} / 100`}</span>
    </div>
  );
}

function DepartmentRow({ row }: { row: RiskRow }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto]">
      {/* Nazwa do 2 linii (etykieta „Pozostałe działy (…)” z API jest długa); liczba osób osobno, żeby nie znikała w ucięciu. */}
      <span className="flex min-w-0 flex-col">
        <span className="line-clamp-2 break-words font-semibold">{row.name}</span>
        <span className="text-xs text-muted">
          {row.people} {plural(row.people, 'osoba', 'osoby', 'osób')}
        </span>
      </span>
      <span className="order-3 col-span-2 min-w-0 text-sm text-muted sm:order-none sm:col-span-1">
        {row.drivers[0] ? driverText(row.drivers[0]) : row.score === null ? 'Za mało danych' : 'Bez wyraźnych słabych punktów'}
      </span>
      <span className="flex items-center gap-2 justify-self-end">
        {row.score !== null && row.level !== null ? (
          <>
            <span className="hidden h-1.5 w-20 rounded-full bg-border sm:block" aria-hidden="true">
              <span className={`block h-1.5 rounded-full ${LEVEL_BAR[row.level]}`} style={{ width: `${Math.max(row.score, 3)}%` }} />
            </span>
            <span className={`w-8 text-right font-bold [font-variant-numeric:tabular-nums] ${LEVEL_TEXT[row.level]}`}>{row.score}</span>
            <span className="sr-only">/ 100, {LEVEL_LABEL[row.level].toLowerCase()}</span>
          </>
        ) : (
          <span className="text-sm text-muted">—</span>
        )}
      </span>
    </li>
  );
}

export default function RiskPanel({ risk }: { risk: RiskOverview }) {
  const { organization, departments, recommendations } = risk;
  return (
    <Card role="region" className="mb-6 p-5 sm:p-6" aria-labelledby="risk-heading">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-10">
        <div className="flex flex-col gap-4">
          <h2 id="risk-heading" className="flex items-center gap-2 text-lg font-bold tracking-[-0.01em]">
            <ShieldAlert size={20} className="text-accent" aria-hidden="true" /> Ryzyko ludzkie
          </h2>
          {organization.score !== null && organization.level !== null ? (
            <>
              <div className="flex items-end gap-4">
                <ScoreGauge score={organization.score} level={organization.level} />
                <div className="flex flex-col gap-1.5">
                  <p className="text-[40px] font-extrabold leading-none tracking-[-0.02em] [font-variant-numeric:tabular-nums]">
                    {organization.score}
                    <span className="text-base font-bold text-muted"> / 100</span>
                  </p>
                  <Pill tone={LEVEL_TONE[organization.level]} dot>
                    {LEVEL_LABEL[organization.level]}
                  </Pill>
                </div>
              </div>
              <div className="flex gap-8">
                <ScorePart label="Szkolenia" value={organization.trainingScore} />
                <ScorePart label={`Phishing (${risk.phishingWindowDays} dni)`} value={organization.phishingScore} />
              </div>
              <RiskTrend points={risk.history ?? []} />
            </>
          ) : (
            <p className="rounded-btn border border-dashed border-border bg-paper p-4 text-sm text-muted">
              Za mało danych. Wskaźnik pojawi się po przypisaniu szkoleń obowiązkowych albo po pierwszej kampanii phishingowej.
            </p>
          )}
          <details className="text-sm text-muted">
            <summary className={`cursor-pointer rounded font-semibold text-ink ${FOCUS_RING}`}>Jak liczymy wskaźnik</summary>
            <p className="mt-2">
              0 to brak widocznego ryzyka, 100 najwyższe. Szkolenia: udział nieukończonych szkoleń obowiązkowych (zaległe liczą się
              półtora raza). Phishing: kliknięcia i wpisane dane z symulacji z ostatnich {risk.phishingWindowDays} dni, pomniejszone o
              zgłoszenia. Phishing waży 60%, szkolenia 40%. Działy mniejsze niż {risk.minDepartmentSize} osób pokazujemy razem, żeby
              wynik nie wskazywał konkretnych ludzi.
            </p>
          </details>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {recommendations.length > 0 && (
            <section aria-labelledby="risk-recommendations">
              <h3 id="risk-recommendations" className="mb-2 text-sm font-bold uppercase tracking-[0.06em] text-muted">
                Co zrobić najpierw
              </h3>
              <ul className="flex flex-col gap-2">
                {recommendations.map((recommendation, index) => {
                  const action = DRIVER_ACTION[recommendation.driver.code];
                  return (
                    <li
                      key={`${index}-${recommendation.driver.code}`}
                      className="flex flex-col gap-1 rounded-btn border border-border bg-paper px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    >
                      <span className="min-w-0 text-sm">
                        {recommendation.departmentName && <b className="font-semibold">{recommendation.departmentName}: </b>}
                        {driverText(recommendation.driver)}
                      </span>
                      <Link href={action.href} className={`inline-flex shrink-0 items-center gap-1 rounded text-sm font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
                        {action.text} <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section aria-labelledby="risk-departments">
            <h3 id="risk-departments" className="mb-1 text-sm font-bold uppercase tracking-[0.06em] text-muted">
              Działy od najbardziej narażonych
            </h3>
            {departments.length > 0 ? (
              <ul className="divide-y divide-border">
                {departments.map((row) => (
                  <DepartmentRow key={row.departmentId ?? `${row.kind}-${row.name}`} row={row} />
                ))}
              </ul>
            ) : (
              <p className="py-3 text-sm text-muted">
                Ranking działów pojawi się, gdy co najmniej jeden dział będzie miał {risk.minDepartmentSize} lub więcej osób.
              </p>
            )}
          </section>
        </div>
      </div>
    </Card>
  );
}
