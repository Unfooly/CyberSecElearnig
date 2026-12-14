'use client';

import { useState } from 'react';
import { Library } from '@/components/icons';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { CATEGORY_LABELS } from '@/lib/course-categories';
import EmptyState from '@/components/ui/EmptyState';
import { SelectField } from '@/components/ui/Fields';
import SegmentFilter from '@/components/ui/SegmentFilter';
import CourseCard from './CourseCard';

type Tab = 'mandatory' | 'overdue';

function matchesTab(course: CourseAssignmentSummary, tab: Tab | null): boolean {
  if (tab === 'mandatory') return course.mandatory;
  if (tab === 'overdue') return course.status === 'OVERDUE';
  return true;
}

// „Twoje moduły” wg makiety `start` (redesign saas, D-306): w nagłówku filtr Wszystkie / Obowiązkowe / Zaległe z licznikami (ten sam
// SegmentFilter co listy admina) i kategoria. Filtrowanie po stronie klienta jednej, już pobranej listy przypisanych modułów - filtr
// kategorii zawęża tę listę, nie odkrywa nowych kursów (te są w katalogu niżej).
// Karty w siatce to białe karty z wysuwanym opisem (D-340, druga makieta „Moduły”; zastępuje okładki z D-339); aktywny moduł (ten z karty
// „Aktualna misja”) wyróżniony ramką. Siatka w lewej kolumnie (9/12 od xl): 4 karty w rzędzie dopiero od 2xl - przy xl kolumna ma ~720 px.
export default function CourseLibrary({
  courses,
  contentBase,
  activeCourseId = null,
}: {
  courses: CourseAssignmentSummary[];
  contentBase: string;
  activeCourseId?: string | null;
}) {
  const [tab, setTab] = useState<Tab | null>(null);
  const [category, setCategory] = useState<string>('all');
  const categories = Array.from(new Set(courses.map((c) => c.category)));
  const filtered = courses.filter((course) => matchesTab(course, tab) && (category === 'all' || course.category === category));

  return (
    <section aria-labelledby="my-cases-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="my-cases-heading" className="text-lg font-semibold tracking-[-0.01em]">
          Twoje moduły
        </h2>
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          <SegmentFilter
            label="Pokaż moduły"
            value={tab}
            onChange={setTab}
            segments={[
              { key: null, label: 'Wszystkie', count: courses.length },
              { key: 'mandatory', label: 'Obowiązkowe', count: courses.filter((c) => matchesTab(c, 'mandatory')).length },
              { key: 'overdue', label: 'Zaległe', count: courses.filter((c) => matchesTab(c, 'overdue')).length },
            ]}
          />
          <label className="w-full sm:w-auto">
            <span className="sr-only">Kategoria</span>
            <SelectField value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="all">Wszystkie kategorie</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c] ?? c}
                </option>
              ))}
            </SelectField>
          </label>
        </div>
      </div>

      {filtered.length === 0 ? (
        tab === 'overdue' && category === 'all' ? (
          // Pusty filtr „Zaległe” to dobra wiadomość, nie brak wyników (B-190).
          <EmptyState icon={Library} title="Brak zaległych modułów" description="Wszystko na czas. Tak trzymaj!" />
        ) : (
          <EmptyState icon={Library} title="Brak modułów w tym widoku" description="Zmień filtr albo kategorię, żeby zobaczyć pozostałe szkolenia." />
        )
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((course) => (
            <li key={course.assignmentId} className="min-w-0">
              <CourseCard course={course} contentBase={contentBase} active={course.courseId === activeCourseId} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
