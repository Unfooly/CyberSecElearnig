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
        <h2 id="experience-heading" className="text-lg font-bold tracking-[-0.01em]">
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
        <ol className="mt-4 space-y-2.5">
          {axes.map((axis, index) => (
            <li key={`${axis.label}-${index}`} className="flex items-center gap-3 text-sm">
              <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent-solid text-[11px] font-bold text-white">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate">{axis.label}</span>
              <span className="font-bold [font-variant-numeric:tabular-nums]">{axis.percent}%</span>
            </li>
          ))}
        </ol>
      </section>
    </Card>
  );
}
