import Link from 'next/link';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import { FOCUS_RING } from '@/components/ui/Button';
import type { RiskOverview, RiskRow } from '@/lib/dashboard-types';
import type { DepartmentLeague } from '@/lib/dashboard-standing-types';
import { plural } from '@/lib/plural';
import { LEVEL_SHORT, LEVEL_TONE } from '../risk-labels';
import { COMPLETION_OK, pct } from './overview-format';

// „Działy” na Przeglądzie (przebudowa 2026-12-07): te same wiersze i progi prywatności co wskaźnik ryzyka (dział od minDepartmentSize osób,
// phishing od 3 odbiorców), od najwyższego ryzyka, z punktami na osobę z ligi działów (kwartał; brak - gdy ranking wyłączony albo dział poza
// ligą). Pełna tabela (trudność symulacji) jest w zakładce „Działy i ludzie”. Na telefonie wiersze jako karty.

const MAX_ROWS = 5;

export function sortedDepartments(rows: RiskRow[]): RiskRow[] {
  return [...rows].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

const TooFew = () => <span className="text-xs text-muted">za mało danych</span>;

/** Punkty na osobę z ligi; dział poza ligą - „—” (czytnik: „brak”). Wspólne dla Przeglądu i tabeli działów (D-281). */
export function Points({ value }: { value: number | undefined }) {
  if (value === undefined)
    return (
      <span className="text-muted">
        <span aria-hidden="true">—</span>
        <span className="sr-only">brak</span>
      </span>
    );
  return <>{value}</>;
}

function Completion({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-xs text-muted">brak przypisań</span>;
  return (
    <span className="flex items-center gap-2">
      <span className="h-[5px] w-[70px] shrink-0 rounded-full bg-border" aria-hidden="true">
        <span className={`block h-full rounded-full ${value >= COMPLETION_OK ? 'bg-accent' : 'bg-warning'}`} style={{ width: `${Math.max(value, 2)}%` }} />
      </span>
      <span className="[font-variant-numeric:tabular-nums]">{pct(value)}</span>
    </span>
  );
}

function Risk({ row }: { row: RiskRow }) {
  if (row.score === null || row.level === null) return <TooFew />;
  return (
    <Pill tone={LEVEL_TONE[row.level]}>
      {LEVEL_SHORT[row.level]} {row.score}
    </Pill>
  );
}

export default function OverviewDepartments({
  risk,
  league,
  allHref,
}: {
  risk: RiskOverview | null;
  league: DepartmentLeague | null;
  /** Zakładka „Działy i ludzie”; bez adresu (podgląd na stronie głównej, D-282) - bez linku. */
  allHref?: string;
}) {
  const rows = sortedDepartments(risk?.departments ?? []).slice(0, MAX_ROWS);
  const points = new Map((league?.enabled ? league.departments : []).map((department) => [department.departmentId, department.pointsPerPerson]));
  const pointsOf = (row: RiskRow) => (row.departmentId ? points.get(row.departmentId) : undefined);
  const minSize = risk?.minDepartmentSize ?? 5;

  return (
    <Card role="region" aria-labelledby="overview-departments-heading" className="flex min-w-0 flex-col gap-2.5 px-5 py-4">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h2 id="overview-departments-heading" className="text-base font-extrabold">
          Działy
        </h2>
        <span className="text-[13px] text-muted">od najwyższego ryzyka, działy od {minSize} {plural(minSize, 'osoby', 'osób', 'osób')}</span>
        {allHref && (
          <Link href={allHref} className={`ml-auto rounded text-[13px] font-bold text-accent-ink hover:underline ${FOCUS_RING}`}>
            Wszystkie działy i osoby
          </Link>
        )}
      </div>
      {risk === null ? (
        <p role="alert" className="text-sm text-muted">
          Nie udało się wczytać działów. Odśwież stronę za chwilę.
        </p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted">Porównanie działów pojawi się, gdy co najmniej jeden dział będzie miał {minSize} {plural(minSize, 'osobę', 'osoby', 'osób')}.</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2 sm:hidden" aria-label="Działy">
            {rows.map((row) => (
              <li key={`${row.kind}-${row.departmentId ?? row.name}`} className="rounded-btn border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 font-bold">{row.name}</span>
                  <Risk row={row} />
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  <dt className="text-muted">Osoby</dt>
                  <dd className="text-right">{row.people}</dd>
                  <dt className="text-muted">Ukończone</dt>
                  <dd className="text-right">{row.completionRate != null ? pct(row.completionRate) : 'brak przypisań'}</dd>
                  <dt className="text-muted">Klika</dt>
                  <dd className="text-right">{row.clickRate != null ? pct(row.clickRate) : 'za mało danych'}</dd>
                  <dt className="text-muted">Zgłasza</dt>
                  <dd className="text-right">{row.reportRate != null ? pct(row.reportRate) : 'za mało danych'}</dd>
                  <dt className="text-muted">Punkty na osobę</dt>
                  <dd className="text-right">
                    <Points value={pointsOf(row)} />
                  </dd>
                </dl>
              </li>
            ))}
          </ul>
          <div className="relative hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th scope="col" className="pb-2 pr-3 font-semibold">
                    Dział
                  </th>
                  <th scope="col" className="pb-2 pr-3 text-right font-semibold">
                    Osoby
                  </th>
                  <th scope="col" className="pb-2 pr-3 font-semibold">
                    Ukończone
                  </th>
                  <th scope="col" className="pb-2 pr-3 text-right font-semibold">
                    Klika
                  </th>
                  <th scope="col" className="pb-2 pr-3 text-right font-semibold">
                    Zgłasza
                  </th>
                  <th scope="col" className="pb-2 pr-3 text-right font-semibold">
                    Punkty na osobę
                  </th>
                  <th scope="col" className="pb-2 text-right font-semibold">
                    Ryzyko
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.kind}-${row.departmentId ?? row.name}`} className="border-t border-border">
                    <th scope="row" className="py-1.5 pr-3 text-left font-bold">
                      {/* Jedna linia - długa nazwa działu nie wypycha Przeglądu poza ekran; pełna w podpowiedzi i w zakładce Działy i ludzie.
                          max-w na span, nie na komórce (max-width komórki tabeli nie działa pewnie we wszystkich przeglądarkach). */}
                      <span className="block max-w-[18rem] truncate" title={row.name}>
                        {row.name}
                      </span>
                    </th>
                    <td className="py-1.5 pr-3 text-right [font-variant-numeric:tabular-nums]">{row.people}</td>
                    <td className="py-1.5 pr-3">
                      <Completion value={row.completionRate} />
                    </td>
                    <td className="py-1.5 pr-3 text-right [font-variant-numeric:tabular-nums]">{row.clickRate != null ? pct(row.clickRate) : <TooFew />}</td>
                    <td className="py-1.5 pr-3 text-right [font-variant-numeric:tabular-nums]">{row.reportRate != null ? pct(row.reportRate) : <TooFew />}</td>
                    <td className="py-1.5 pr-3 text-right [font-variant-numeric:tabular-nums]">
                      <Points value={pointsOf(row)} />
                    </td>
                    <td className="py-1.5 text-right">
                      <Risk row={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
