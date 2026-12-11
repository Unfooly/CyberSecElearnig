import InfoTip from '@/components/ui/InfoTip';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import DashCard, { Bar } from './DashCard';
import { scoreTone } from './tone';
import { formatPercent } from '@/lib/dashboard-format';

// Moduły wg makiety `dashboard-pelny` (D-299; dane D-238): każdy kurs z przypisaniami w organizacji - nazwa, „ukończyło z przypisanych”,
// pasek i % ukończenia. Typowego czasu nie pokazujemy, dopóki wyliczanie nie zostanie poprawione (przegląd właściciela, PR 8). Najtrudniejsze
// pytanie (najniższy % poprawnych, min. 5 odpowiedzi, zaokrąglone do 10 - API) w dymku „i”. Bez wyników quizów (decyzja właściciela „Bez
// wyników w modułach”): admin widzi imiennie, kto ukończył, więc ze zmiany średniej wyliczyłby wynik konkretnej osoby.

const pct = formatPercent;

export default function ModulesCard({ modules, hardest }: { modules: DashboardSummary['modules'] | null; hardest: DashboardSummary['hardestQuestion'] }) {
  return (
    <DashCard
      title="Moduły"
      titleId="modules-heading"
      action={
        modules !== null &&
        modules.length > 0 && (
          <InfoTip label="Moduły: jak czytać" align="right">
            Ukończenie modułu wśród osób, którym go przypisano. Wyników quizów nie pokazujemy, żeby nie dało się wyliczyć wyniku konkretnej osoby.{' '}
            {hardest ? (
              <>
                Najtrudniejsze pytanie: <q>{hardest.prompt}</q> ({hardest.courseTitle}), około {pct(hardest.correctRate)} poprawnych odpowiedzi.
              </>
            ) : (
              'Najtrudniejsze pytanie pokażemy, gdy któreś pytanie dostanie co najmniej 5 odpowiedzi.'
            )}
          </InfoTip>
        )
      }
    >
      {modules === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać modułów. Odśwież stronę za chwilę.</p>
      ) : modules.length === 0 ? (
        <p className="rounded-btn bg-raised p-5 text-sm text-muted">Statystyki modułów pojawią się po przypisaniu pierwszego kursu w zakładce Przypisania.</p>
      ) : (
        <ol className="flex flex-col">
          {modules.map((module) => (
            <li key={module.courseId} className="grid min-h-[39px] grid-cols-[minmax(0,1fr)_minmax(60px,92px)_44px] items-center gap-3.5 text-sm">
              <span className="min-w-0 truncate" title={module.title}>
                {module.title}
                <span className="ml-2 text-xs text-muted [font-variant-numeric:tabular-nums]">
                  {module.completed} z {module.assigned}
                  <span className="sr-only"> ukończyło</span>
                </span>
              </span>
              <Bar value={module.completionRate ?? 0} tone={module.completionRate === null ? undefined : scoreTone(module.completionRate)} />
              <b className="text-right font-extrabold [font-variant-numeric:tabular-nums]">
                {module.completionRate === null ? '–' : pct(module.completionRate)}
                <span className="sr-only"> ukończenia</span>
              </b>
            </li>
          ))}
        </ol>
      )}
    </DashCard>
  );
}
