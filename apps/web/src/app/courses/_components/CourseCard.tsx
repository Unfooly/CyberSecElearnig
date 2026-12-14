import Link from 'next/link';
import { Check } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';
import { contentAssetUrl } from '@/lib/content-assets';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { categoryIcon } from './CourseCategoryIcon';
import CourseThumbnail from './CourseThumbnail';
import { blocksProgress, isStarted } from './NextCaseHero';

/** Postęp modułu w procentach: ukończony 100, rozpoczęty - udział przerobionych bloków, nowy (także zaległy nieotwarty) 0. */
export function progressPercent(course: CourseAssignmentSummary): number {
  if (course.status === 'COMPLETED') return 100;
  return isStarted(course) ? blocksProgress(course).percent : 0;
}

/** Ciemne tło okładki bez grafiki - stonowany odcień tematu (kategoria), duża ikona w tle. */
const FALLBACK_BG: Record<string, string> = {
  PHISHING_SOCIAL_ENGINEERING: 'from-[#1E1B3A] to-[#14161D]',
  EMAIL_SECURITY: 'from-[#1E1B3A] to-[#14161D]',
  IT_HYGIENE: 'from-[#14293A] to-[#14161D]',
  INCIDENT_RESPONSE: 'from-[#3A1B22] to-[#14161D]',
  MALWARE: 'from-[#3A1B22] to-[#14161D]',
  GENERAL_AWARENESS: 'from-[#163029] to-[#14161D]',
};

/**
 * Pigułka statusu na okładce. Kolor nigdy sam nie niesie stanu - zawsze jest tekst. Tło `black/70` (nie przezroczyste odcienie z makiety):
 * pigułka leży na samej okładce, bez gradientu - na jasnej miniaturze tekst musi dalej mieć >= 4.5:1.
 */
function StatusPill({ course, percent }: { course: CourseAssignmentSummary; percent: number }) {
  const base = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full border bg-black/70 px-2 py-0.5 text-xs font-medium backdrop-blur-sm';
  if (course.status === 'COMPLETED') {
    return (
      <span className={`${base} border-emerald-500/40 text-emerald-300`}>
        <Check size={12} aria-hidden="true" />
        Ukończony
      </span>
    );
  }
  if (course.status === 'OVERDUE') {
    return <span className={`${base} border-amber-400/40 text-amber-200`}>Zaległy{isStarted(course) ? ` · ${percent}%` : ''}</span>;
  }
  if (isStarted(course)) {
    return <span className={`${base} border-purple-400/40 text-purple-200`}>W toku · {percent}%</span>;
  }
  return <span className={`${base} border-white/20 text-zinc-200`}>Nie rozpoczęto</span>;
}

/**
 * Karta modułu jako cała klikalna okładka (D-339, makieta „new desig” Moduły; zastępuje kompaktową kartę z przyciskiem z D-317):
 * okładka modułu na całej karcie (bez grafiki - ciemny gradient tematu z dużą ikoną), ciemny gradient od dołu pod tekstem, w lewym górnym
 * rogu pigułka statusu, na dole tytuł (h3), czas i procent, cienki pasek. Okładka i karta są zawsze ciemne (także w jasnym motywie) - jasny tekst na nich ma
 * stały kontrast niezależny od motywu panelu. Aktywny moduł (ten z karty „Aktywna misja”) ma fioletową obwódkę.
 */
export default function CourseCard({ course, contentBase, active = false }: { course: CourseAssignmentSummary; contentBase: string; active?: boolean }) {
  const Icon = categoryIcon(course.category);
  const completed = course.status === 'COMPLETED';
  const started = isStarted(course);
  const percent = progressPercent(course);
  const hasCover = contentAssetUrl(contentBase, course.thumbnail, 'image') !== null;

  return (
    <Link
      href={`/courses/${course.courseId}`}
      data-active={active || undefined}
      // Aktywna: obrys fokusu dalej niż obwódka (ten sam kolor i odstęp zlałyby się - fokus byłby niewidoczny, WCAG 2.4.7).
      className={`group relative flex aspect-[16/10] min-h-[200px] flex-col justify-end overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#14161D] p-4 transition-[transform,box-shadow] hover:shadow-lg motion-safe:hover:-translate-y-0.5 ${FOCUS_RING} ${
        active ? 'ring-2 ring-accent ring-offset-2 ring-offset-paper focus-visible:outline-offset-[6px]' : ''
      }`}
    >
      {hasCover ? (
        <span aria-hidden="true" className="absolute inset-0">
          <CourseThumbnail
            contentBase={contentBase}
            thumbnail={course.thumbnail}
            title={course.title}
            className="h-full w-full object-cover opacity-85 transition-transform duration-300 motion-safe:group-hover:scale-105"
          />
        </span>
      ) : (
        <span aria-hidden="true" className={`absolute inset-0 grid place-items-center bg-gradient-to-br ${FALLBACK_BG[course.category] ?? 'from-[#23253A] to-[#14161D]'}`}>
          <Icon size={88} strokeWidth={1.2} className="-translate-y-4 text-white/15" />
        </span>
      )}
      <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#0B0C10]/95 via-[#0B0C10]/45 to-transparent" />

      {/* Tytuł pierwszy w DOM (czytnik słyszy najpierw, który to moduł; nagłówki h3 do nawigacji), status wizualnie w lewym górnym rogu. */}
      <span className="relative z-10 block">
        <h3 className="line-clamp-2 text-base font-semibold leading-snug text-white">{course.title}</h3>
        <span className="mt-0.5 block text-xs text-zinc-300 [font-variant-numeric:tabular-nums]">
          {course.durationMinutes} min · {percent}% ukończone
          {completed && course.score !== null ? ` · wynik ${course.score}%` : ''}
        </span>
        {/* Procent jest w tekście wyżej - pasek tylko dla oka. */}
        <span aria-hidden="true" className="mt-3 block h-1 overflow-hidden rounded-full bg-white/15">
          {percent > 0 && <span className={`block h-full rounded-full ${completed ? 'bg-emerald-400' : started ? 'bg-purple-500' : 'bg-zinc-400'}`} style={{ width: `${percent}%` }} />}
        </span>
      </span>

      <span className="absolute left-4 top-4 z-10">
        <StatusPill course={course} percent={percent} />
      </span>
    </Link>
  );
}
