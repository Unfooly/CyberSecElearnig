import { Users } from 'lucide-react';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import { plural } from '@/lib/plural';
import type { RiskOverview, RiskRow } from '@/lib/dashboard-types';
import type { DepartmentWithDifficulty } from '@/lib/simulation-difficulty';
import type { DepartmentLeague } from '@/lib/dashboard-standing-types';
import { LEVEL_SHORT, LEVEL_TONE } from './risk-labels';
import InfoTip from './InfoTip';
import { Points, sortedDepartments } from './overview/OverviewDepartments';
import DifficultyMeter from './DifficultyMeter';
import DepartmentDifficultyButton from './DepartmentDifficultyButton';

// Działy (D-238): osoby, ukończenie, kliknięcia, zgłoszenia, trudność symulacji (D-242 - ustawienie działu, nie wynik), punkty na osobę z ligi
// (D-281), ryzyko - od najwyższego ryzyka; te same wiersze co wskaźnik ryzyka, więc te same progi prywatności:
// dział od minDepartmentSize osób (mniejsze razem jako „Pozostałe działy”), phishing od 3 dostarczonych wiadomości (poniżej - „za mało
// danych”, nigdy liczba). Na telefonie tabela przewija się poziomo we własnej karcie.

const pct = (value: number | null | undefined) => (value === null || value === undefined ? null : `${String(value).replace('.', ',')}%`);

function Completion({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-muted">brak przypisań</span>;
  const tone = value >= 90 ? 'bg-success' : value >= 60 ? 'bg-accent' : 'bg-warning';
  return (
    <span className="flex items-center gap-3">
      <span className="h-1.5 w-24 shrink-0 rounded-full bg-border" aria-hidden="true">
        <span className={`block h-1.5 rounded-full ${tone}`} style={{ width: `${Math.max(value, 2)}%` }} />
      </span>
      <span className="w-10 text-right [font-variant-numeric:tabular-nums]">{pct(value)}</span>
    </span>
  );
}

const TOO_FEW = <span className="text-xs text-muted">za mało danych</span>;

function Row({ row, points, showPoints }: { row: RiskRow; points: number | undefined; showPoints: boolean }) {
  return (
    <tr className="border-b border-border last:border-b-0 hover:bg-raised">
      <th scope="row" className="max-w-[14rem] px-4 py-3.5 text-left font-semibold sm:px-5">
        <span className="line-clamp-2">{row.name}</span>
      </th>
      <td className="px-4 py-3.5 text-right [font-variant-numeric:tabular-nums]">{row.people}</td>
      <td className="px-4 py-3.5">
        <Completion value={row.completionRate} />
      </td>
      <td className="px-4 py-3.5 text-right [font-variant-numeric:tabular-nums]">{pct(row.clickRate) ?? TOO_FEW}</td>
      <td className="px-4 py-3.5 text-right [font-variant-numeric:tabular-nums]">{pct(row.reportRate) ?? TOO_FEW}</td>
      <td className="px-4 py-3.5">
        {row.kind === 'DEPARTMENT' && row.simulationDifficulty ? (
          <DifficultyMeter difficulty={row.simulationDifficulty} />
        ) : (
          // Wiersze zbiorcze („Bez działu”, „Pozostałe działy”) nie mają jednego ustawienia.
          <span className="text-muted">
            <span aria-hidden="true">—</span>
            <span className="sr-only">nie dotyczy</span>
          </span>
        )}
      </td>
      {showPoints && (
        <td className="px-4 py-3.5 text-right [font-variant-numeric:tabular-nums]">
          <Points value={points} />
        </td>
      )}
      <td className="px-4 py-3.5 pr-5">
        {row.score !== null && row.level !== null ? (
          <Pill tone={LEVEL_TONE[row.level]} dot>
            {LEVEL_SHORT[row.level]} {row.score}
          </Pill>
        ) : (
          TOO_FEW
        )}
      </td>
    </tr>
  );
}

export default function DepartmentsRiskTable({
  risk,
  league = null,
  difficultyPreview,
}: {
  risk: RiskOverview | null;
  /** Liga działów (D-240): kolumna „Punkty na osobę” (D-281 - osobna karta ligi znika). Bez ligi albo przy wyłączonym rankingu - bez kolumny. */
  league?: DepartmentLeague | null;
  /** Tylko podgląd /dev/dashboard-harness: lista działów do okna trudności (bez backendu) i czy okno jest otwarte na starcie. */
  difficultyPreview?: { departments: DepartmentWithDifficulty[]; open: boolean };
}) {
  const rows = sortedDepartments(risk?.departments ?? []);
  const minSize = risk?.minDepartmentSize ?? 5;
  const phishingDays = risk?.phishingWindowDays ?? 90;
  // Punkty tylko dla działów, które liga pokazuje (próg liczebności, ranking włączony) - pozostałe „—”.
  const showPoints = league?.enabled === true;
  const points = new Map((showPoints ? league.departments : []).map((department) => [department.departmentId, department.pointsPerPerson]));
  return (
    <Card role="region" aria-labelledby="departments-heading" className="min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
        <div className="flex min-w-0 flex-1 basis-72 items-start gap-2.5">
          <Users size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-1.5">
              <h2 id="departments-heading" className="text-lg font-bold tracking-[-0.01em]">
                Działy
              </h2>
              <InfoTip label="Jak liczymy działy" icon>
                Pokazujemy działy z co najmniej {minSize} {plural(minSize, 'osobą', 'osobami', 'osobami')}; mniejsze razem jako „Pozostałe działy”.
                Kliknięcia i zgłoszenia liczymy z symulacji z ostatnich {phishingDays} dni, niezależnie od wybranego okresu, od 3 odbiorców.
                Trudność symulacji to ustawienie działu, nie wynik.
                {showPoints && ' Punkty na osobę: 100 za każde ukończone szkolenie w tym kwartale, bez premii za wynik; tylko działy z ligi.'}
              </InfoTip>
            </div>
            <p className="text-xs text-muted">
              Od najwyższego ryzyka, działy od {minSize} {plural(minSize, 'osoby', 'osób', 'osób')}
            </p>
          </div>
        </div>
        {/* Ustawienie, nie dane - dostępne także, gdy tabela jest pusta (działy poniżej progu też mają trudność). Na wydruku zbędne. */}
        {risk !== null && (
          <div className="print:hidden">
            <DepartmentDifficultyButton initialDepartments={difficultyPreview?.departments} defaultOpen={difficultyPreview?.open} />
          </div>
        )}
      </div>
      {risk === null ? (
        <p className="px-6 pb-6 text-sm text-muted">Nie udało się wczytać działów. Odśwież stronę za chwilę.</p>
      ) : rows.length === 0 ? (
        <p className="mx-5 mb-5 rounded-btn border border-dashed border-border bg-raised p-5 text-sm text-muted sm:mx-6 sm:mb-6">
          Porównanie działów pojawi się, gdy co najmniej jeden dział będzie miał {minSize} {plural(minSize, 'osobę', 'osoby', 'osób')} - przypisz
          ludzi do działów w zakładce Zespół.
        </p>
      ) : (
        // Przewijanie poziome tylko wewnątrz karty (telefon); fokus z klawiatury pozwala przewinąć strzałkami. `relative`: teksty sr-only
        // w komórkach (position: absolute) muszą mieć blok zawierający wewnątrz przewijanego kontenera - inaczej wystają poza stronę.
        <div className="relative overflow-x-auto" tabIndex={0} role="group" aria-label="Tabela działów - przewiń w bok, aby zobaczyć wszystkie kolumny">
          <table className="w-full min-w-[880px] border-collapse text-sm">
            <thead>
              <tr className="border-y border-border text-[13px] font-medium text-muted">
                <th scope="col" className="px-4 py-3 text-left sm:px-5">
                  Dział
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Osoby
                </th>
                <th scope="col" className="px-4 py-3 text-left">
                  Ukończone
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Klika
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Zgłasza
                </th>
                <th scope="col" className="px-4 py-3 text-left">
                  Trudność symulacji
                </th>
                {showPoints && (
                  <th scope="col" className="px-4 py-3 text-right">
                    Punkty na osobę
                  </th>
                )}
                <th scope="col" className="px-4 py-3 pr-5 text-left">
                  Ryzyko
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <Row
                  key={`${row.kind}-${row.departmentId ?? row.name}`}
                  row={row}
                  showPoints={showPoints}
                  points={row.departmentId ? points.get(row.departmentId) : undefined}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
