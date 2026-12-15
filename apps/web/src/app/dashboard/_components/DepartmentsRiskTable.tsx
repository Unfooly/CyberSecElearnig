import InfoTip from '@/components/ui/InfoTip';
import { plural } from '@/lib/plural';
import type { RiskOverview, RiskRow } from '@/lib/dashboard-types';
import { DIFFICULTY_LABEL } from '@/lib/simulation-difficulty';
import type { DepartmentWithDifficulty } from '@/lib/simulation-difficulty';
import DashCard from './DashCard';
import DepartmentDifficultyButton from './DepartmentDifficultyButton';
import { LEVEL_SHORT } from './risk-labels';
import { riskTone, TONE_CHIP } from './tone';
import { formatPercent } from '@/lib/dashboard-format';

// Działy wg makiety „new desig” Przegląd 1:1 (D-314, D-349; dane D-238): osoby, ukończenie, kliknięcia, zgłoszenia zwykłym tekstem, trudność
// symulacji (D-242 - ustawienie działu, nie wynik), ryzyko w plakietce w kolorze poziomu; bez pasków na przemian, wiersze rozdzielone
// linią. Okres phishingu jest w dymku „i”, a na wydruku (dymków nie widać) w stopce. Te same progi prywatności co wskaźnik ryzyka: dział od
// minDepartmentSize osób (mniejsze razem jako „Pozostałe działy”), phishing od 3 dostarczonych wiadomości (poniżej - kreska, nigdy liczba).
// Na telefonie tabela przewija się poziomo we własnej karcie.

const pct = (value: number | null | undefined) => (value === null || value === undefined ? null : formatPercent(value));

function Dash({ text }: { text: string }) {
  return (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">{text}</span>
    </>
  );
}

// Makieta „new desig” Przegląd 1:1 (D-314): wiersze rozdzielone linią (bez pasków tła), wartości zwykłym tekstem, tylko ryzyko jako liczba
// w kolorze poziomu (kolor nie jest jedynym sygnałem - poziom słownie dla czytnika).
const CELL = 'h-[46px] border-b border-border px-3 group-last:border-b-0';

function Row({ row }: { row: RiskRow }) {
  return (
    <tr className="group">
      <th scope="row" className={`${CELL} max-w-[11rem] text-left font-normal`}>
        <span className="line-clamp-2">{row.name}</span>
      </th>
      <td className={`${CELL} whitespace-nowrap [font-variant-numeric:tabular-nums]`}>
        {row.people} {plural(row.people, 'osoba', 'osoby', 'osób')}
      </td>
      <td className={`${CELL} [font-variant-numeric:tabular-nums]`}>{pct(row.completionRate) ?? <Dash text="brak przypisań" />}</td>
      <td className={`${CELL} [font-variant-numeric:tabular-nums]`}>{pct(row.clickRate) ?? <Dash text="za mało danych" />}</td>
      <td className={`${CELL} [font-variant-numeric:tabular-nums]`}>{pct(row.reportRate) ?? <Dash text="za mało danych" />}</td>
      <td className={CELL}>
        {row.kind === 'DEPARTMENT' && row.simulationDifficulty ? (
          <>
            <span className="sr-only">Trudność symulacji: </span>
            {DIFFICULTY_LABEL[row.simulationDifficulty]}
          </>
        ) : (
          // Wiersze zbiorcze („Bez działu”, „Pozostałe działy”) nie mają jednego ustawienia.
          <Dash text="nie dotyczy" />
        )}
      </td>
      <td className={CELL}>
        {row.score !== null && row.level !== null ? (
          <span className={`inline-block min-w-[30px] rounded-md px-1.5 py-0.5 text-center font-semibold [font-variant-numeric:tabular-nums] ${TONE_CHIP[riskTone(row.score)]}`}>
            {row.score}
            <span className="sr-only">, ryzyko {LEVEL_SHORT[row.level]}</span>
          </span>
        ) : (
          <Dash text="za mało danych" />
        )}
      </td>
    </tr>
  );
}

export default function DepartmentsRiskTable({
  risk,
  difficultyPreview,
}: {
  risk: RiskOverview | null;
  /** Tylko podgląd /dev/dashboard-harness: lista działów do okna trudności (bez backendu) i czy okno jest otwarte na starcie. */
  difficultyPreview?: { departments: DepartmentWithDifficulty[]; open: boolean };
}) {
  const rows = risk?.departments ?? [];
  const minSize = risk?.minDepartmentSize ?? 5;
  const phishingDays = risk?.phishingWindowDays ?? 90;
  return (
    <DashCard
      title="Działy"
      titleId="departments-heading"
      subtitle="Wyniki i poziom ryzyka w zespołach"
      action={
        risk !== null && (
          <>
            <InfoTip label="Działy: jak czytać" align="right">
              Pokazujemy działy z co najmniej {minSize} {plural(minSize, 'osobą', 'osobami', 'osobami')}; mniejsze razem. Kliknięcia i zgłoszenia z
              symulacji z ostatnich {phishingDays} dni (niezależnie od wybranego okresu), od 3 odbiorców. Ryzyko 0-100, wyżej = gorzej.
            </InfoTip>
            {/* Ustawienie, nie dane - dostępne także, gdy tabela jest pusta (działy poniżej progu też mają trudność). Na wydruku zbędne. */}
            <span className="print:hidden">
              <DepartmentDifficultyButton initialDepartments={difficultyPreview?.departments} defaultOpen={difficultyPreview?.open} />
            </span>
          </>
        )
      }
    >
      {risk === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać działów. Odśwież stronę za chwilę.</p>
      ) : rows.length === 0 ? (
        <p className="rounded-btn bg-raised p-5 text-sm text-muted">
          Porównanie działów pojawi się, gdy co najmniej jeden dział będzie miał {minSize} {plural(minSize, 'osobę', 'osoby', 'osób')} - przypisz
          ludzi do działów w zakładce Zespół.
        </p>
      ) : (
        // Przewijanie poziome tylko wewnątrz karty (telefon); fokus z klawiatury pozwala przewinąć strzałkami. `relative`: teksty sr-only
        // w komórkach (position: absolute) muszą mieć blok zawierający wewnątrz przewijanego kontenera - inaczej wystają poza stronę.
        <>
          <div className="relative overflow-x-auto" tabIndex={0} role="group" aria-label="Tabela działów - przewiń w bok, aby zobaczyć wszystkie kolumny">
            <table className="w-full min-w-[600px] border-separate border-spacing-0 text-[13.5px]">
              <thead>
                <tr>
                  {['Dział', 'Osoby', 'Ukończenie', 'Kliknięcia', 'Zgłoszenia', 'Trudność', 'Ryzyko'].map((label, index, all) => (
                    <th
                      key={label}
                      scope="col"
                      className={`h-10 border-b border-border bg-raised px-3 text-left font-medium text-muted ${index === 0 ? 'rounded-tl-lg' : ''} ${index === all.length - 1 ? 'rounded-tr-lg' : ''}`}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <Row key={`${row.kind}-${row.departmentId ?? row.name}`} row={row} />
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 hidden border-t border-border pt-3 text-[13px] leading-relaxed text-muted print:block">
            Wyświetlono {rows.length} {plural(rows.length, 'dział', 'działy', 'działów')} • kliknięcia i zgłoszenia z ostatnich {phishingDays} dni
          </p>
        </>
      )}
    </DashCard>
  );
}
