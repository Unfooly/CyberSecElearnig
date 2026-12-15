import Link from 'next/link';
import { ArrowRight } from '@/components/icons';
import InfoTip from '@/components/ui/InfoTip';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import DashCard, { Bar, CARD_LINK } from './DashCard';
import { formatPercent } from '@/lib/dashboard-format';

// Moduły wg makiety `dashboard-pelny` (D-299; dane D-238): każdy kurs z przypisaniami w organizacji - nazwa, „ukończyło z przypisanych”,
// pasek i % ukończenia. Typowego czasu nie pokazujemy, dopóki wyliczanie nie zostanie poprawione (przegląd właściciela, PR 8). Najtrudniejsze
// pytanie (najniższy % poprawnych, min. 5 odpowiedzi, zaokrąglone do 10 - API) w dymku „i”. Bez wyników quizów (decyzja właściciela „Bez
// wyników w modułach”): admin widzi imiennie, kto ukończył, więc ze zmiany średniej wyliczyłby wynik konkretnej osoby.

export default function ModulesCard({ modules, hardest }: { modules: DashboardSummary['modules'] | null; hardest: DashboardSummary['hardestQuestion'] }) {
  return (
    <DashCard
      title="Moduły"
      titleId="modules-heading"
      subtitle="Postęp ukończenia szkoleń"
      action={
        modules !== null &&
        modules.length > 0 && (
          <>
            <InfoTip label="Moduły: jak czytać" align="right">
              Ukończenie modułu wśród osób, którym go przypisano. Wyników quizów nie pokazujemy, żeby nie dało się wyliczyć wyniku konkretnej osoby.{' '}
              {hardest ? (
                <>
                  Najtrudniejsze pytanie: <q>{hardest.prompt}</q> ({hardest.courseTitle}), około {formatPercent(hardest.correctRate)} poprawnych odpowiedzi.
                </>
              ) : (
                'Najtrudniejsze pytanie pokażemy, gdy któreś pytanie dostanie co najmniej 5 odpowiedzi.'
              )}
            </InfoTip>
            <Link href="/dashboard/assignments" aria-label="Zobacz wszystkie szkolenia" className={`${CARD_LINK} print:hidden`}>
              Zobacz wszystkie
              <ArrowRight aria-hidden="true" size={15} strokeWidth={2} />
            </Link>
          </>
        )
      }
    >
      {modules === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać modułów. Odśwież stronę za chwilę.</p>
      ) : modules.length === 0 ? (
        <p className="rounded-btn bg-raised p-5 text-sm text-muted">Statystyki modułów pojawią się po przypisaniu pierwszego kursu w sekcji Szkolenia.</p>
      ) : (
        <ol className="flex flex-col">
          {modules.map((module) => (
            <li key={module.courseId} className="grid min-h-[44px] grid-cols-[minmax(0,1fr)_minmax(48px,64px)_44px] items-center gap-4 text-sm 2xl:grid-cols-[minmax(0,1fr)_minmax(48px,150px)_44px]">
              {/* Skraca się tylko tytuł; „N z M” zawsze w całości. */}
              <span className="flex min-w-0 items-baseline">
                <span className="min-w-0 truncate" title={module.title}>
                  {module.title}
                </span>
                <span className="ml-2 shrink-0 text-xs text-muted [font-variant-numeric:tabular-nums]">
                  {module.completed} z {module.assigned}
                  <span className="sr-only"> ukończyło</span>
                </span>
              </span>
              {/* Pasek w fiolecie marki (D-314: fiolet na paskach postępu; makieta „new desig” Aktywność). */}
              <Bar value={module.completionRate ?? 0} />
              <b className="text-right font-extrabold [font-variant-numeric:tabular-nums]">
                {module.completionRate === null ? '–' : formatPercent(module.completionRate)}
                <span className="sr-only"> ukończenia</span>
              </b>
            </li>
          ))}
        </ol>
      )}
    </DashCard>
  );
}
