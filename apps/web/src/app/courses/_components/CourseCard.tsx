import Link from 'next/link';
import { ArrowRight, Check, Clock } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';
import { contentAssetUrl } from '@/lib/content-assets';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { moduleArt } from '@/lib/module-art';
import { categoryIcon } from './CourseCategoryIcon';
import CourseThumbnail from './CourseThumbnail';
import { blocksProgress, isStarted } from './NextCaseHero';
import { XP } from './UserGamificationCard';

/** Postęp modułu w procentach: ukończony 100, rozpoczęty - udział przerobionych bloków, nowy (także zaległy nieotwarty) 0. */
export function progressPercent(course: CourseAssignmentSummary): number {
  if (course.status === 'COMPLETED') return 100;
  return isStarted(course) ? blocksProgress(course).percent : 0;
}

/** Tekst statusu - ten sam w pigułce i w nazwie linku dla czytnika. */
function statusText(course: CourseAssignmentSummary, percent: number): string {
  if (course.status === 'COMPLETED') return 'Ukończony';
  if (course.status === 'OVERDUE') return isStarted(course) ? `Zaległy · ${percent}%` : 'Zaległy';
  return isStarted(course) ? `W toku · ${percent}%` : 'Nie rozpoczęto';
}

const PILL = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums';

/** Stan niesie tekst; kolor, ikona i kropka tylko go wzmacniają. */
function StatusPill({ course, text }: { course: CourseAssignmentSummary; text: string }) {
  if (course.status === 'COMPLETED') {
    return (
      <span className={`${PILL} bg-success-soft text-success-ink`}>
        <Check size={12} />
        {text}
      </span>
    );
  }
  if (course.status === 'OVERDUE') {
    return (
      <span className={`${PILL} bg-warning-soft text-warning-ink`}>
        <Clock size={12} />
        {text}
      </span>
    );
  }
  if (isStarted(course)) {
    return (
      <span className={`${PILL} bg-accent-soft text-accent-ink`}>
        <Clock size={12} />
        {text}
      </span>
    );
  }
  return (
    <span className={`${PILL} bg-hover text-ink-2`}>
      <span className="h-1.5 w-1.5 rounded-full bg-border-strong" />
      {text}
    </span>
  );
}

/**
 * Kafelek modułu wg makiety właściciela (D-348, zastępuje kartę z wysuwanym opisem z D-340): cała karta to jeden link. U góry pigułka
 * statusu, „+X XP” (z API) i czas; niżej tytuł, krótki opis i ilustracja po prawej; pasek postępu (nierozpoczęty - sama linia), na dole
 * „Obowiązkowy/Opcjonalny” i akcja. Ilustrację i opis daje `lib/module-art`; moduł spoza listy pokazuje miniaturę albo ikonę tematu
 * i opis z API. Bez pełnego fioletu - jedyne pełne CTA jest w „Aktualnym module”. Aktywny moduł z fioletową ramką.
 */
export default function CourseCard({ course, contentBase, active = false }: { course: CourseAssignmentSummary; contentBase: string; active?: boolean }) {
  const Icon = categoryIcon(course.category);
  const art = moduleArt(course.thumbnail);
  const completed = course.status === 'COMPLETED';
  const started = isStarted(course);
  const percent = progressPercent(course);
  const status = statusText(course, percent);
  const action = completed ? 'Podsumowanie' : started ? 'Kontynuuj naukę' : 'Rozpocznij';
  const description = art?.summary ?? (course.subtitle?.trim() || null);
  // Ukończony moduł - bez „+X XP”: nagroda już zdobyta, pigułka sugerowałaby, że jest jeszcze do wzięcia.
  const xp = !completed && typeof course.completionXp === 'number' && course.completionXp > 0 ? course.completionXp : null;
  // Sam czas, bez liczby bloków, i „Obowiązkowy/Opcjonalny” zamiast procentu (D-344).
  const meta = `${course.durationMinutes} min`;
  const mandatory = course.mandatory ? 'Obowiązkowy' : 'Opcjonalny';
  const hasCover = contentAssetUrl(contentBase, course.thumbnail, 'image') !== null;

  return (
    <Link
      href={`/courses/${course.courseId}`}
      aria-label={`${course.title}. ${status}. ${meta}. ${mandatory}. ${action}`}
      aria-describedby={description ? `course-${course.assignmentId}-description` : undefined}
      data-active={active || undefined}
      // Aktywny moduł: ramka 2 px w akcencie (`p-[17px]` wyrównuje treść z kartami o ramce 1 px) i poświata z makiety w ciemnym motywie.
      className={`card-surface group flex h-full flex-col rounded-card border bg-surface transition-colors ${FOCUS_RING} ${
        active ? 'border-2 border-accent p-[17px] dark:shadow-[0_0_22px_-8px_rgb(139_92_246/0.7)]' : 'border-border p-[18px] hover:border-border-strong'
      }`}
    >
      <span aria-hidden="true" className="flex items-center gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <StatusPill course={course} text={status} />
          {xp !== null && <span className={`${PILL} border border-border py-px text-ink-2`}>+{XP.format(xp)} XP</span>}
        </span>
        <span className="ml-auto shrink-0 text-xs text-muted tabular-nums">{meta}</span>
      </span>

      <div className="mt-2.5 flex flex-1 items-start justify-between gap-3">
        <div className="min-w-0 flex-1 pt-1.5">
          <h3 className="line-clamp-2 text-lg font-semibold leading-snug [text-wrap:balance]">{course.title}</h3>
          {description && (
            <p id={`course-${course.assignmentId}-description`} className="mt-1 line-clamp-4 text-sm leading-snug text-muted">
              {description}
            </p>
          )}
        </div>
        {art ? (
          // Ilustracje są rysowane pod ciemne tło - w jasnym motywie stoją na ciemnym kafelku.
          // eslint-disable-next-line @next/next/no-img-element -- statyczna grafika z public/modules (webp w docelowym rozmiarze)
          <img src={art.image} alt="" width={304} height={262} loading="lazy" className="h-auto w-[104px] shrink-0 rounded-card bg-[#16111E] dark:bg-transparent" />
        ) : hasCover ? (
          <CourseThumbnail
            contentBase={contentBase}
            thumbnail={course.thumbnail}
            title={course.title}
            className="aspect-[304/262] w-[104px] shrink-0 rounded-card object-cover"
          />
        ) : (
          <span aria-hidden="true" data-cover-icon className="grid h-14 w-14 shrink-0 place-items-center rounded-card border border-border bg-surface text-ink">
            <Icon size={28} strokeWidth={1.8} />
          </span>
        )}
      </div>

      <div aria-hidden="true" className="mt-3">
        {completed || started ? (
          <span data-progress className="block h-2 overflow-hidden rounded-full bg-border">
            {percent > 0 && <span data-progress-fill className={`block h-full rounded-full ${completed ? 'bg-success' : 'bg-accent'}`} style={{ width: `${percent}%` }} />}
          </span>
        ) : (
          <span className="my-[3.5px] block h-px bg-border" />
        )}
        <span className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <span className={`${PILL} bg-hover text-ink-2`}>{mandatory}</span>
          <span className={`inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium ${started ? 'text-accent-ink' : 'text-ink'}`}>
            {action}
            <ArrowRight size={14} />
          </span>
        </span>
      </div>
    </Link>
  );
}
