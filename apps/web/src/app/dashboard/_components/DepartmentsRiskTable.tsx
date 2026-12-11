import InfoTip from '@/components/ui/InfoTip';
import { plural } from '@/lib/plural';
import type { RiskOverview, RiskRow } from '@/lib/dashboard-types';
import { DIFFICULTY_LABEL } from '@/lib/simulation-difficulty';
import type { DepartmentWithDifficulty } from '@/lib/simulation-difficulty';
import DashCard from './DashCard';
import DepartmentDifficultyButton from './DepartmentDifficultyButton';
import { LEVEL_SHORT } from './risk-labels';
import { clickTone, riskTone, scoreTone, TONE_CHIP, TONE_TEXT } from './tone';
import { formatPercent } from '@/lib/dashboard-format';

// Działy wg makiety `dashboard-pelny` (D-299; dane D-238): osoby, ukończenie (kolor oceny), kliknięcia (pigułka w kolorze oceny), zgłoszenia,
// trudność symulacji (D-242 - ustawienie działu, nie wynik), ryzyko (pigułka w kolorze poziomu). Wiersze na przemian z tłem. Te same progi prywatności co wskaźnik ryzyka: dział od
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

const CELL = 'h-[52px] px-3 group-even:bg-raised';
// Pigułka z kolorem oceny (D-299): kliknięcia do 10% / do 20% / powyżej, ryzyko jak poziomy API; liczba zawsze w środku (nie sam kolor).
const PILL = 'inline-block min-w-[58px] rounded-md px-2 py-[5px] text-center font-bold [font-variant-numeric:tabular-nums]';

function Row({ row }: { row: RiskRow }) {
  const click = pct(row.clickRate);
  return (
    <tr className="group">
      <th scope="row" className={`${CELL} max-w-[11rem] rounded-l-lg text-left font-semibold`}>
        <span className="line-clamp-2">{row.name}</span>
      </th>
      <td className={`${CELL} [font-variant-numeric:tabular-nums]`}>{row.people}</td>
      <td
        className={`${CELL} font-semibold [font-variant-numeric:tabular-nums] ${row.completionRate === null || row.completionRate === undefined ? '' : TONE_TEXT[scoreTone(row.completionRate)]}`}
      >
        {pct(row.completionRate) ?? <Dash text="brak przypisań" />}
      </td>
      <td className={CELL}>
        {click && row.clickRate !== null && row.clickRate !== undefined ? (
          <span className={`${PILL} ${TONE_CHIP[clickTone(row.clickRate)]}`}>{click}</span>
        ) : (
          <Dash text="za mało danych" />
        )}
      </td>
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
      <td className={`${CELL} rounded-r-lg text-right`}>
        {row.score !== null && row.level !== null ? (
          <span className={`${PILL} min-w-[44px] ${TONE_CHIP[riskTone(row.score)]}`}>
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
        <div className="relative -mx-1 overflow-x-auto px-1" tabIndex={0} role="group" aria-label="Tabela działów - przewiń w bok, aby zobaczyć wszystkie kolumny">
          <table className="w-full min-w-[600px] border-separate border-spacing-0 text-[13.5px]">
            <thead>
              <tr>
                {['Dział', 'Osoby', 'Ukończenie', 'Kliknięcia', 'Zgłoszenia', 'Trudność', 'Ryzyko'].map((label, index, all) => (
                  <th
                    key={label}
                    scope="col"
                    className={`border-b border-border px-3 pb-4 font-semibold ${index === all.length - 1 ? 'text-right' : 'text-left'}`}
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
      )}
    </DashCard>
  );
}
