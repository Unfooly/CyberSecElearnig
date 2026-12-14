import Link from 'next/link';
import { Check } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';
import { contentAssetUrl } from '@/lib/content-assets';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { plural } from '@/lib/plural';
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

/** Miękka pigułka statusu. Kolor nigdy sam nie niesie stanu - zawsze jest tekst. */
function StatusPill({ course, text }: { course: CourseAssignmentSummary; text: string }) {
  const base = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium [font-variant-numeric:tabular-nums]';
  if (course.status === 'COMPLETED') {
    return (
      <span className={`${base} bg-success-soft text-success-ink`}>
        <Check size={12} aria-hidden="true" />
        {text}
      </span>
    );
  }
  if (course.status === 'OVERDUE') return <span className={`${base} bg-warning-soft text-warning-ink`}>{text}</span>;
  if (isStarted(course)) return <span className={`${base} bg-accent-soft text-accent-ink`}>{text}</span>;
  return <span className={`${base} border border-border bg-surface text-muted`}>{text}</span>;
}

/** Wiersz metadanych: czas i bloki (moduł bez bloków - sam czas). */
function metaText(course: CourseAssignmentSummary): string {
  if (course.totalBlocks <= 0) return `${course.durationMinutes} min`;
  const done = course.status === 'COMPLETED' ? course.totalBlocks : blocksProgress(course).done;
  return `${course.durationMinutes} min · ${done} z ${course.totalBlocks} ${plural(course.totalBlocks, 'bloku', 'bloków', 'bloków')}`;
}

// Wysuwanie tylko z kursorem (hover: hover) i przy fokusie z klawiatury; na dotyku panel stoi w miejscu, a karta i tak otwiera moduł.
const REVEAL = '[@media(hover:hover)]:group-hover:top-[14px] group-focus-visible:top-[14px]';
const EXPAND_TITLE = '[@media(hover:hover)]:group-hover:line-clamp-2 group-focus-visible:line-clamp-2';
const EXPAND_DESCRIPTION = '[@media(hover:hover)]:group-hover:line-clamp-4 group-focus-visible:line-clamp-4';

/**
 * Karta modułu z wysuwanym opisem („slide-up reveal”, D-340 - prośba właściciela): cała karta to jeden link, stała wysokość. U góry szara
 * warstwa z miniaturą modułu albo ikoną tematu (na hover przygasa), w rogach pigułka statusu i „+X XP” (z API). Niżej biały panel: czas
 * i bloki, tytuł, opis w 1 linii, pasek i wiersz „X% · Kontynuuj →”; na hover (z kursorem) i przy fokusie panel wysuwa się prawie do góry
 * karty, tytuł do 2 linii, opis do 4. Bez pełnego fioletu - jedyne pełne CTA jest w „Aktualnej misji”. Aktywny moduł z fioletową ramką.
 */
export default function CourseCard({ course, contentBase, active = false }: { course: CourseAssignmentSummary; contentBase: string; active?: boolean }) {
  const Icon = categoryIcon(course.category);
  const completed = course.status === 'COMPLETED';
  const started = isStarted(course);
  const percent = progressPercent(course);
  const status = statusText(course, percent);
  const action = completed ? 'Podsumowanie' : started ? 'Kontynuuj' : 'Rozpocznij';
  const description = course.subtitle?.trim() || null;
  const xp = typeof course.completionXp === 'number' && course.completionXp > 0 ? course.completionXp : null;
  const hasCover = contentAssetUrl(contentBase, course.thumbnail, 'image') !== null;

  return (
    <Link
      href={`/courses/${course.courseId}`}
      aria-label={`${course.title}. ${status}. ${action}`}
      aria-describedby={description ? `course-${course.assignmentId}-description` : undefined}
      data-active={active || undefined}
      className={`card-surface group relative block h-[248px] overflow-hidden rounded-2xl border bg-surface shadow-card transition-shadow hover:shadow-md ${FOCUS_RING} ${
        active ? 'border-accent ring-1 ring-accent/25' : 'border-border'
      }`}
    >
      <span aria-hidden="true" className="relative flex h-[112px] items-center justify-center overflow-hidden bg-raised">
        <span className="flex h-full w-full items-center justify-center transition-[transform,opacity] duration-300 motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-95 [@media(hover:hover)]:group-hover:opacity-40 group-focus-visible:opacity-40">
          {hasCover ? (
            <CourseThumbnail contentBase={contentBase} thumbnail={course.thumbnail} title={course.title} className="h-full w-full object-cover" />
          ) : (
            <span className={`grid h-14 w-14 place-items-center rounded-2xl ${completed ? 'bg-success-soft text-success-ink' : 'bg-accent-soft text-accent-ink'}`}>
              <Icon size={28} strokeWidth={1.8} />
            </span>
          )}
        </span>
      </span>
      <span aria-hidden="true" className="absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-2">
        <StatusPill course={course} text={status} />
        {xp !== null && (
          <span className="whitespace-nowrap rounded-full border border-border bg-surface px-2 py-0.5 text-xs font-semibold text-success-ink [font-variant-numeric:tabular-nums]">
            +{XP.format(xp)} XP
          </span>
        )}
      </span>

      {/* Biały panel; „uchwyt” pośrodku górnej krawędzi zaznacza granicę także po wysunięciu. */}
      <span
        className={`absolute inset-x-0 bottom-0 top-[96px] z-20 flex flex-col rounded-t-2xl bg-surface px-5 pb-4 pt-4 transition-[top] duration-300 ease-out motion-reduce:transition-none before:absolute before:left-1/2 before:top-1.5 before:h-1 before:w-10 before:-translate-x-1/2 before:rounded-full before:bg-border ${REVEAL}`}
      >
        <span className="block text-xs font-medium text-muted [font-variant-numeric:tabular-nums]">{metaText(course)}</span>
        <h3 className={`mt-1 line-clamp-1 text-base font-semibold leading-snug ${EXPAND_TITLE}`}>{course.title}</h3>
        {description && <span id={`course-${course.assignmentId}-description`} className={`mt-1.5 line-clamp-1 text-sm text-muted ${EXPAND_DESCRIPTION}`}>{description}</span>}

        <span className="mt-auto block pt-3" aria-hidden="true">
          <span className="block h-1.5 overflow-hidden rounded-full bg-raised">
            {percent > 0 && <span className={`block h-full rounded-full ${completed ? 'bg-success' : 'bg-accent'}`} style={{ width: `${percent}%` }} />}
          </span>
          <span className="mt-2 flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-muted [font-variant-numeric:tabular-nums]">{percent}%</span>
            <span className={`font-semibold ${completed ? 'text-ink' : 'text-accent-ink'}`}>{action} →</span>
          </span>
        </span>
      </span>
    </Link>
  );
}
