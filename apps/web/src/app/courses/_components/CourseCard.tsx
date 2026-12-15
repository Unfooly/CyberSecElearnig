import Link from 'next/link';
import { FOCUS_RING } from '@/components/ui/Button';
import { contentAssetUrl } from '@/lib/content-assets';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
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

/**
 * Pigułki na górnej warstwie leżą na miniaturze modułu - ciemne, nieprzezroczyste tło i biały tekst (jak D-339), bo kontrast miękkich
 * kolorów stanu w ciemnym motywie zależałby od obrazka. Stan niesie tekst; kolorowa kropka tylko go wzmacnia.
 */
const PILL = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-black/70 px-2 py-0.5 text-xs font-medium text-white [font-variant-numeric:tabular-nums]';

function StatusPill({ course, text }: { course: CourseAssignmentSummary; text: string }) {
  if (course.status === 'COMPLETED') {
    return (
      <span className={PILL}>
        <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
        {text}
      </span>
    );
  }
  const dot = course.status === 'OVERDUE' ? 'bg-warning' : isStarted(course) ? 'bg-accent' : 'bg-white/60';
  return (
    <span className={PILL}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {text}
    </span>
  );
}

/** Wiersz metadanych: sam czas (liczba bloków zdjęta z karty - prośba właściciela 2026-12-15; postęp niesie pasek i pigułka statusu). */
function metaText(course: CourseAssignmentSummary): string {
  return `${course.durationMinutes} min`;
}

/** Podpis pod paskiem zamiast procentu (prośba właściciela 2026-12-15): czy moduł jest obowiązkowy - z przypisania (API). */
function mandatoryText(course: CourseAssignmentSummary): string {
  return course.mandatory ? 'Obowiązkowy' : 'Opcjonalny';
}

// Wysuwanie tylko z kursorem (hover: hover) i przy fokusie z klawiatury; na dotyku panel stoi w miejscu, a karta i tak otwiera moduł.
// Wysunięty panel kończy się pod pigułkami (top 40 px) - status („Zaległy”) zostaje widoczny. Na dotyku (hover: none) panel startuje
// wyżej, żeby tytuł zawsze mieścił 2 linie (decyzja właściciela po review).
const REVEAL = '[@media(hover:hover)]:group-hover:top-[40px] group-focus-visible:top-[40px]';
const EXPAND_TITLE = '[@media(hover:none)]:line-clamp-2 [@media(hover:hover)]:group-hover:line-clamp-2 group-focus-visible:line-clamp-2';
const EXPAND_DESCRIPTION = '[@media(hover:hover)]:group-hover:line-clamp-3 group-focus-visible:line-clamp-3';

/**
 * Karta modułu z wysuwanym opisem („slide-up reveal”, D-340 - prośba właściciela): cała karta to jeden link, stała wysokość. U góry szara
 * warstwa z miniaturą modułu albo ikoną tematu (na hover przygasa), w rogach pigułka statusu i „+X XP” (z API). Niżej biały panel: czas,
 * tytuł, opis w 1 linii, pasek i wiersz „Obowiązkowy/Opcjonalny · Kontynuuj →”; na hover (z kursorem) i przy fokusie panel wysuwa się prawie do góry
 * karty (pod pigułki), tytuł do 2 linii, opis do 3. Bez pełnego fioletu - jedyne pełne CTA jest w „Aktualnym module”. Aktywny moduł z fioletową ramką.
 */
export default function CourseCard({ course, contentBase, active = false }: { course: CourseAssignmentSummary; contentBase: string; active?: boolean }) {
  const Icon = categoryIcon(course.category);
  const completed = course.status === 'COMPLETED';
  const started = isStarted(course);
  const percent = progressPercent(course);
  const status = statusText(course, percent);
  const action = completed ? 'Podsumowanie' : started ? 'Kontynuuj' : 'Rozpocznij';
  const description = course.subtitle?.trim() || null;
  // Ukończony moduł - bez „+X XP”: nagroda już zdobyta, pigułka sugerowałaby, że jest jeszcze do wzięcia.
  const xp = !completed && typeof course.completionXp === 'number' && course.completionXp > 0 ? course.completionXp : null;
  const meta = metaText(course);
  const mandatory = mandatoryText(course);
  const hasCover = contentAssetUrl(contentBase, course.thumbnail, 'image') !== null;

  return (
    <Link
      href={`/courses/${course.courseId}`}
      aria-label={`${course.title}. ${status}. ${meta}. ${mandatory}. ${action}`}
      aria-describedby={description ? `course-${course.assignmentId}-description` : undefined}
      data-active={active || undefined}
      className={`card-surface group relative block h-[248px] overflow-hidden rounded-card border bg-surface transition-colors ${FOCUS_RING} ${
        // D-343 etap 3: płasko - bez cienia i poświaty; aktywny moduł wyróżnia fioletowa ramka 2 px (grubość, nie sam kolor - karta pod
        // kursorem ma ciemniejszą ramkę 1 px o podobnej jasności).
        active ? 'border-2 border-accent' : 'border-border hover:border-border-strong'
      }`}
    >
      <span aria-hidden="true" className="relative flex h-[112px] items-center justify-center overflow-hidden bg-raised">
        <span className="flex h-full w-full items-center justify-center transition-[transform,opacity] duration-300 motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-95 [@media(hover:hover)]:group-hover:opacity-40 group-focus-visible:opacity-40">
          {hasCover ? (
            <CourseThumbnail contentBase={contentBase} thumbnail={course.thumbnail} title={course.title} className="h-full w-full object-cover" />
          ) : (
            <span className={`grid h-14 w-14 place-items-center rounded-card ${completed ? 'bg-success-soft text-success-ink' : 'border border-border bg-surface text-ink'}`} data-cover-icon>
              <Icon size={28} strokeWidth={1.8} />
            </span>
          )}
        </span>
      </span>
      <span aria-hidden="true" className="absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-2">
        <StatusPill course={course} text={status} />
        {xp !== null && (
          <span className={`${PILL} font-semibold`}>+{XP.format(xp)} XP</span>
        )}
      </span>

      {/* Biały panel; „uchwyt” pośrodku górnej krawędzi zaznacza granicę także po wysunięciu. */}
      <div
        className={`absolute inset-x-0 bottom-0 top-[96px] z-20 [@media(hover:none)]:top-[76px] flex flex-col rounded-t-2xl bg-surface px-5 pb-4 pt-4 transition-[top] duration-300 ease-out motion-reduce:transition-none before:absolute before:left-1/2 before:top-1.5 before:h-1 before:w-10 before:-translate-x-1/2 before:rounded-full before:bg-border ${REVEAL}`}
      >
        <span className="block text-xs font-medium text-muted [font-variant-numeric:tabular-nums]">{meta}</span>
        <h3 className={`mt-1 line-clamp-1 text-base font-semibold leading-snug ${EXPAND_TITLE}`}>{course.title}</h3>
        {description && <span id={`course-${course.assignmentId}-description`} className={`mt-1.5 line-clamp-1 text-sm text-muted ${EXPAND_DESCRIPTION}`}>{description}</span>}

        {/* pt-2: wysunięty panel (tytuł 2 linie, opis 3) mieści się w 248 px bez ucinania (review D-340, druga runda). */}
        <span className="mt-auto block pt-2" aria-hidden="true">
          <span className="block h-1.5 overflow-hidden rounded-full bg-raised">
            {percent > 0 && <span className={`block h-full rounded-full ${completed ? 'bg-success' : 'bg-accent'}`} style={{ width: `${percent}%` }} />}
          </span>
          <span className="mt-2 flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-muted">{mandatory}</span>
            <span className={`font-semibold ${completed ? 'text-ink' : 'text-accent-ink'}`}>{action} →</span>
          </span>
        </span>
      </div>
    </Link>
  );
}
