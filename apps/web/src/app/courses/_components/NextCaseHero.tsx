import { ArrowRight, Trophy } from '@/components/icons';
import { ButtonLink } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import { contentAssetUrl } from '@/lib/content-assets';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { plural } from '@/lib/plural';
import { categoryIcon } from './CourseCategoryIcon';
import CourseThumbnail from './CourseThumbnail';

/** Moduł, od którego warto zacząć: najpierw zaległy, potem rozpoczęty, potem pierwszy nowy (kolejność z API). */
export function nextCourse(courses: CourseAssignmentSummary[]): CourseAssignmentSummary | undefined {
  const pending = courses.filter((course) => course.status !== 'COMPLETED');
  return pending.find((course) => course.status === 'OVERDUE') ?? pending.find((course) => course.status === 'IN_PROGRESS') ?? pending[0];
}

const blocksText = (done: number, total: number) => `${done} z ${total} ${plural(total, 'bloku', 'bloków', 'bloków')}`;

/** Ukończone bloki (obcięte do liczby bloków) i procent; wspólne dla karty następnego modułu i karty na liście. */
export function blocksProgress(course: Pick<CourseAssignmentSummary, 'currentBlockIndex' | 'totalBlocks'>): { done: number; percent: number } {
  const done = Math.min(course.currentBlockIndex, course.totalBlocks);
  return { done, percent: course.totalBlocks > 0 ? Math.round((done / course.totalBlocks) * 100) : 0 };
}

/** Zaległy, ale nigdy nieotwarty moduł to wciąż „Zacznij”, nie „Kontynuuj” (karta w siatce pokazuje wtedy pasek 0%, D-317). */
export function isStarted(course: Pick<CourseAssignmentSummary, 'status' | 'currentBlockIndex'>): boolean {
  return course.status === 'IN_PROGRESS' || (course.status === 'OVERDUE' && course.currentBlockIndex > 0);
}

// Karta następnego modułu (D-306, wygląd D-339): tytuł, pasek z „X% · Y z Z bloków · N min” i jeden przycisk; okładka po prawej. Bez opisu
// i „+X XP” z makiety - API przypisań nie podaje ani podtytułu modułu, ani nagrody (katalog pomija przypisane moduły, więc stamtąd też
// nie). Wszystko ukończone - gratulacja bez przycisku.
export default function NextCaseHero({ courses, contentBase }: { courses: CourseAssignmentSummary[]; contentBase: string }) {
  if (courses.length === 0) {
    return (
      <Card className="flex h-full items-center p-6 sm:p-8">
        <section aria-labelledby="next-case-heading">
          <h2 id="next-case-heading" className="text-[22px] font-extrabold tracking-[-0.01em]">
            Nie masz jeszcze przypisanych modułów
          </h2>
          <p className="mt-2 text-muted">Gdy administrator przypisze Ci szkolenie, pojawi się tutaj jako pierwszy moduł do ukończenia.</p>
        </section>
      </Card>
    );
  }

  const next = nextCourse(courses);
  if (!next) {
    return (
      <Card className="flex h-full items-center p-6 sm:p-8">
        <section aria-labelledby="next-case-heading" className="flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-success-soft text-success-ink" aria-hidden="true">
            <Trophy size={28} strokeWidth={2} />
          </span>
          <div>
            <h2 id="next-case-heading" className="text-[22px] font-extrabold tracking-[-0.01em]">
              Wszystkie moduły ukończone
            </h2>
            <p className="mt-1 text-muted">Gratulacje! Nic więcej nie jest teraz wymagane.</p>
          </div>
        </section>
      </Card>
    );
  }

  const started = isStarted(next);
  const hasThumbnail = contentAssetUrl(contentBase, next.thumbnail, 'image') !== null;
  const { done, percent } = blocksProgress(next);
  const Icon = categoryIcon(next.category);

  // Karta „Aktywna misja” wg makiety „new desig” Moduły (D-339): matowo-czarna, zawsze ciemna (też w jasnym motywie - jasny tekst ma stały
  // kontrast), tekst po lewej, okładka modułu po prawej wtopiona gradientem (telefon i lg: okładka nad tekstem). Jedyny pełny fioletowy przycisk na stronie.
  return (
    <section
      aria-labelledby="next-case-heading"
      // Tekst i okładka obok siebie od md, ale przy lg (karta w kolumnie 8/12 obok menu, ~530 px) jedna pod drugą - kolumna tekstu miałaby
      // ok. 200 px; znów obok siebie od xl.
      className="grid h-full min-h-[260px] grid-cols-1 overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#0B0C10] md:grid-cols-12 lg:grid-cols-1 xl:grid-cols-12"
    >
      <div className="flex min-w-0 flex-col justify-between p-6 sm:p-7 md:col-span-6 lg:col-auto xl:col-span-6">
        <div>
          <p className="flex flex-wrap items-center gap-2">
            <span className="w-fit rounded-full border border-purple-500/30 bg-purple-500/15 px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-purple-300">
              Aktywna misja
            </span>
            {next.status === 'OVERDUE' && (
              <span className="w-fit rounded-full border border-amber-400/30 bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-amber-200">
                Zaległy
              </span>
            )}
          </p>
          <h2 id="next-case-heading" className="mt-3 text-2xl font-semibold leading-tight text-white [text-wrap:balance]">
            {next.title}
          </h2>
        </div>
        <div className="mt-6">
          {next.totalBlocks > 0 && (
            <>
              <div
                role="progressbar"
                aria-label={`Postęp: ${next.title}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="h-1.5 overflow-hidden rounded-full bg-zinc-800"
              >
                <div className="h-full rounded-full bg-purple-500" style={{ width: `${percent}%` }} />
              </div>
              <p className="mt-2 text-xs text-zinc-400 [font-variant-numeric:tabular-nums]">
                <span className="font-semibold text-purple-300">{percent}%</span> · {blocksText(done, next.totalBlocks)} · {next.durationMinutes} min
              </p>
            </>
          )}
          {next.totalBlocks === 0 && <p className="text-xs text-zinc-400 [font-variant-numeric:tabular-nums]">{next.durationMinutes} min</p>}
          <ButtonLink href={`/courses/${next.courseId}`} className="mt-5 w-full sm:w-fit">
            {started ? 'Kontynuuj moduł' : 'Zacznij moduł'}
            <ArrowRight size={16} aria-hidden="true" />
          </ButtonLink>
        </div>
      </div>
      <div className="relative order-first min-h-[180px] md:order-none md:col-span-6 lg:order-first lg:col-auto xl:order-none xl:col-span-6" aria-hidden="true">
        {hasThumbnail ? (
          <CourseThumbnail
            contentBase={contentBase}
            thumbnail={next.thumbnail}
            title={next.title}
            loading="eager"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-[#1E1B3A] to-[#0B0C10]">
            <Icon size={96} strokeWidth={1.2} className="text-white/15" />
          </span>
        )}
        {/* Wtopienie okładki w tło karty: od lewej przy md i od xl, od dołu na telefonie i przy lg (okładka nad tekstem). */}
        <span className="absolute inset-0 bg-gradient-to-t from-[#0B0C10] via-[#0B0C10]/30 to-transparent md:bg-gradient-to-r lg:bg-gradient-to-t xl:bg-gradient-to-r" />
      </div>
    </section>
  );
}
