import { Check } from '@/components/icons';
import Card from '@/components/ui/Card';
import CertificateDownload from '@/components/CertificateDownload';
import type { MyLearningPath } from '@/lib/assignment-types';

/**
 * Ścieżki szkoleń pracownika (D-236): postęp i certyfikat ukończenia ścieżki - dostępny dopiero, gdy ukończone są wszystkie jej kursy.
 * Bez ścieżek - bez sekcji.
 */
export default function MyLearningPaths({ paths }: { paths: MyLearningPath[] }) {
  if (paths.length === 0) return null;
  return (
    <section aria-labelledby="moje-sciezki-title">
      <h2 id="moje-sciezki-title" className="mb-3 text-lg font-bold tracking-[-0.01em]">
        Twoje ścieżki szkoleń
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        {paths.map((path) => (
          <Card key={path.enrollmentId} className="flex flex-col gap-3 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-bold">{path.pathName}</h3>
              <span className="text-sm font-semibold text-muted">
                Ukończone {path.completed} z {path.total}
              </span>
            </div>
            <ol className="space-y-1 text-sm">
              {path.courses.map((course, index) => (
                <li key={index} className="flex items-start gap-2">
                  {course.completed ? (
                    <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-success-ink" />
                  ) : (
                    <span aria-hidden="true" className="mt-1 h-3 w-3 shrink-0 rounded-full border-2 border-border" />
                  )}
                  <span>
                    {course.title}
                    <span className="sr-only">{course.completed ? ' - ukończony' : ' - do zrobienia'}</span>
                  </span>
                </li>
              ))}
            </ol>
            {path.certificateReady ? (
              <CertificateDownload enrollmentId={path.enrollmentId} accessibleName={`Pobierz certyfikat: ${path.pathName}`} />
            ) : (
              <p className="text-xs text-muted">Certyfikat będzie dostępny po ukończeniu wszystkich kursów ścieżki.</p>
            )}
          </Card>
        ))}
      </div>
    </section>
  );
}
