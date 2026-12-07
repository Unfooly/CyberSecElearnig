import { GraduationCap } from 'lucide-react';
import Card from '@/components/ui/Card';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import InfoTip from './InfoTip';

// Moduły (D-238): ukończenie i typowy czas (mediana, od 3 ukończeń) każdego kursu z przypisaniami w organizacji oraz najtrudniejsze
// pytanie (najniższy % poprawnych odpowiedzi, min. 5 odpowiedzi, procent zaokrąglony do 10 - API). Bez wyników quizów (decyzja
// właściciela „Bez wyników w modułach”): admin widzi imiennie, kto ukończył, więc ze zmiany średniej wyliczyłby wynik konkretnej osoby.

const pct = (value: number) => `${String(value).replace('.', ',')}%`;

export default function ModulesCard({ modules, hardest }: { modules: DashboardSummary['modules'] | null; hardest: DashboardSummary['hardestQuestion'] }) {
  return (
    <Card role="region" aria-labelledby="modules-heading" className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start gap-2.5">
        <GraduationCap size={20} className="mt-0.5 text-accent" aria-hidden="true" />
        <div>
          <div className="flex items-center gap-1.5">
            <h2 id="modules-heading" className="text-lg font-bold tracking-[-0.01em]">
              Moduły
            </h2>
            <InfoTip label="Jak liczymy moduły" icon>
              Ukończenie to odsetek przypisań kursu, które ktoś ukończył. Typowy czas to mediana, pokazujemy ją od 3 ukończeń modułu. Wyników quizów nie
              pokazujemy, żeby nie dało się wyliczyć wyniku konkretnej osoby. Najtrudniejsze pytanie liczymy od 5 odpowiedzi, procent zaokrąglamy do 10.
            </InfoTip>
          </div>
          <p className="text-xs text-muted">Ukończenie i typowy czas przejścia</p>
        </div>
      </div>
      {modules === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać modułów. Odśwież stronę za chwilę.</p>
      ) : modules.length === 0 ? (
        <p className="rounded-btn border border-dashed border-border bg-raised p-5 text-sm text-muted">
          Statystyki modułów pojawią się po przypisaniu pierwszego kursu w zakładce Przypisania.
        </p>
      ) : (
        <>
          <ol className="flex flex-col divide-y divide-border">
            {modules.map((module, index) => (
              <li key={module.courseId} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-3 sm:grid-cols-[auto_minmax(0,1fr)_9rem_4rem]">
                <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-lg bg-raised text-xs font-bold text-muted">
                  {index + 1}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{module.title}</span>
                  <span className="block text-xs text-muted">
                    {module.completed} z {module.assigned} ukończyło
                  </span>
                </span>
                <span className="col-start-2 flex items-center gap-2 sm:col-start-auto">
                  <span className="h-1.5 flex-1 rounded-full bg-border" aria-hidden="true">
                    <span
                      className={`block h-1.5 rounded-full ${module.completionRate !== null && module.completionRate >= 80 ? 'bg-success' : 'bg-warning'}`}
                      style={{ width: `${Math.max(module.completionRate ?? 0, 2)}%` }}
                    />
                  </span>
                  <span className="w-10 text-right text-sm font-bold [font-variant-numeric:tabular-nums]">
                    {module.completionRate === null ? '—' : pct(module.completionRate)}
                    <span className="sr-only"> ukończenia</span>
                  </span>
                </span>
                <span className="col-start-2 text-sm sm:col-start-auto sm:text-right [font-variant-numeric:tabular-nums]">
                  <span className="block font-bold">{module.medianMinutes === null ? '—' : `${module.medianMinutes} min`}</span>
                  <span className="block text-xs text-muted">czas</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted">
            {hardest ? (
              <>
                Najtrudniejsze pytanie: <q className="text-ink-2">{hardest.prompt}</q> ({hardest.courseTitle}), około {pct(hardest.correctRate)} poprawnych
                odpowiedzi.
              </>
            ) : (
              'Najtrudniejsze pytanie pokażemy, gdy któreś pytanie dostanie co najmniej 5 odpowiedzi.'
            )}
          </p>
        </>
      )}
    </Card>
  );
}
