import Card from '@/components/ui/Card';
import { categoryLabel } from '@/lib/course-categories';
import type { CourseAssignmentSummary } from '@/lib/courses-types';

export interface ExperienceAxis {
  label: string;
  percent: number;
}

/** Postęp jednego modułu w procentach: ukończony - 100, inaczej ukończone bloki przypiętej wersji. */
function modulePercent(course: CourseAssignmentSummary): number {
  if (course.status === 'COMPLETED') return 100;
  if (course.totalBlocks <= 0) return 0;
  return Math.round((Math.min(course.currentBlockIndex, course.totalBlocks) / course.totalBlocks) * 100);
}

/**
 * Osie „Doświadczenia” (D-308): kategorie modułów, gdy przypisane moduły są w co najmniej 3 kategoriach (procent osi = średni postęp jej
 * modułów), inaczej same moduły. Kolejność: jak lista modułów z API.
 */
export function experienceAxes(courses: CourseAssignmentSummary[]): ExperienceAxis[] {
  const categories = Array.from(new Set(courses.map((course) => course.category)));
  if (categories.length >= 3) {
    return categories.map((category) => {
      const inCategory = courses.filter((course) => course.category === category);
      return { label: categoryLabel(category), percent: Math.round(inCategory.reduce((sum, course) => sum + modulePercent(course), 0) / inCategory.length) };
    });
  }
  return courses.map((course) => ({ label: course.title, percent: modulePercent(course) }));
}

/**
 * Najmocniejsza kategoria do banera (D-341): oś z najwyższym procentem, tylko gdy osie to kategorie (co najmniej 3) i ma postęp powyżej 0.
 * Przy osiach-modułach kafelek pokazywałby tytuł modułu jako „kategorię” - wtedy null.
 */
export function topCategory(courses: CourseAssignmentSummary[]): ExperienceAxis | null {
  if (new Set(courses.map((course) => course.category)).size < 3) return null;
  const best = experienceAxes(courses).reduce<ExperienceAxis | null>((top, axis) => (top === null || axis.percent > top.percent ? axis : top), null);
  return best && best.percent > 0 ? best : null;
}

const SIZE = 280;
const CENTER = SIZE / 2;
const RADIUS = 96;

function point(index: number, count: number, scale: number): [number, number] {
  const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
  return [CENTER + Math.cos(angle) * RADIUS * scale, CENTER + Math.sin(angle) * RADIUS * scale];
}

const polygon = (count: number, scale: (index: number) => number) =>
  Array.from({ length: count }, (_, index) => point(index, count, scale(index)).map((value) => value.toFixed(1)).join(',')).join(' ');

// „Doświadczenie” wg makiety „osiągnięcia”: wykres radarowy i lista z procentami, oznaczone tymi samymi numerami. Wykres jest ozdobą
// (aria-hidden) - te same dane czyta czytnik z listy. Mniej niż 3 osie - sama lista (radar z 2 osiami to odcinek).
export default function ExperienceCard({ courses }: { courses: CourseAssignmentSummary[] }) {
  const axes = experienceAxes(courses);
  if (axes.length === 0) return null;
  const count = axes.length;

  return (
    <Card className="p-6">
      <section aria-labelledby="experience-heading">
        <h2 id="experience-heading" className="mb-4 text-lg font-semibold">
          Doświadczenie
        </h2>
        {count >= 3 && (
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="mx-auto mt-3 w-full max-w-[280px]" aria-hidden="true" data-testid="experience-radar">
            {[0.25, 0.5, 0.75, 1].map((ring) => (
              <polygon key={ring} points={polygon(count, () => ring)} fill="none" className="stroke-border" strokeWidth="1" />
            ))}
            {axes.map((_, index) => {
              const [x, y] = point(index, count, 1);
              return <line key={index} x1={CENTER} y1={CENTER} x2={x} y2={y} className="stroke-border" strokeWidth="1" />;
            })}
            <polygon
              points={polygon(count, (index) => Math.max(0.04, axes[index].percent / 100))}
              className="fill-accent/20 stroke-accent"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {axes.map((_, index) => {
              const [x, y] = point(index, count, 1.14);
              return (
                <g key={index}>
                  <circle cx={x} cy={y} r="10" className="fill-accent-solid" />
                  <text x={x} y={y} dy="0.35em" textAnchor="middle" className="fill-white text-[11px] font-bold">
                    {index + 1}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
        {/* Numer z wykresu w tekście („1. Higiena IT”) - lista to wersja wykresu dla czytnika; pasek tylko wizualnie powtarza procent. */}
        <ol className="mt-5 space-y-3.5">
          {axes.map((axis, index) => (
            <li key={`${axis.label}-${index}`}>
              <p className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-medium" title={axis.label}>
                  {index + 1}. {axis.label}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{axis.percent}%</span>
              </p>
              <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-raised">
                {axis.percent > 0 && <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(100, axis.percent)}%` }} />}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </Card>
  );
}
