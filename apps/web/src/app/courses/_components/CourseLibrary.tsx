'use client';

import { useState } from 'react';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { CATEGORY_LABELS } from '@/lib/course-categories';
import { Library } from 'lucide-react';
import EmptyState from '@/components/ui/EmptyState';
import { FOCUS_RING } from '@/components/ui/Button';
import { SelectField } from '@/components/ui/Fields';
import CourseCard from './CourseCard';

type Tab = 'all' | 'mandatory' | 'overdue';

const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: 'Wszystkie' },
  { key: 'mandatory', label: 'Obowiązkowe' },
  { key: 'overdue', label: 'Zaległe' },
];

function matchesTab(course: CourseAssignmentSummary, tab: Tab): boolean {
  if (tab === 'mandatory') return course.mandatory;
  if (tab === 'overdue') return course.status === 'OVERDUE';
  return true;
}

export default function CourseLibrary({ courses, contentBase }: { courses: CourseAssignmentSummary[]; contentBase?: string }) {
  // Zakładki i kategoria filtrują po stronie klienta jeden już pobrany
  // zestaw danych - brak dodatkowych zapytań przy przełączaniu. Biblioteka
  // pokazuje WYŁĄCZNIE kursy już przypisane userowi (apps/api nie ma dziś
  // endpointu do przeglądania pełnego katalogu nieprzypisanych kursów) -
  // filtr kategorii zawęża tę samą listę, nie odkrywa nowych kursów.
  const [tab, setTab] = useState<Tab>('all');
  const [category, setCategory] = useState<string>('all');
  const categories = Array.from(new Set(courses.map((c) => c.category)));
  const filtered = courses.filter(
    (course) => matchesTab(course, tab) && (category === 'all' || course.category === category),
  );

  const counts: Record<Tab, number> = {
    all: courses.length,
    mandatory: courses.filter((c) => matchesTab(c, 'mandatory')).length,
    overdue: courses.filter((c) => matchesTab(c, 'overdue')).length,
  };

  return (
    <section aria-labelledby="my-cases-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {/* Jedna lista przypisanych spraw (B-190: wcześniej ta sama lista była też wyżej jako „Twoja ścieżka nauki”). */}
        <h2 id="my-cases-heading" className="text-[22px] font-bold tracking-[-0.015em]">
          Twoje moduły
        </h2>
        <label className="flex items-center gap-2 text-sm font-semibold text-muted">
          Kategoria
          <SelectField value={category} onChange={(event) => setCategory(event.target.value)} className="h-11 [&_select]:h-11">
            <option value="all">Wszystkie kategorie</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c] ?? c}
              </option>
            ))}
          </SelectField>
        </label>
      </div>

      {/* Filtry jako przełączniki (aria-pressed), nie niepełny wzorzec tablist bez paneli i strzałek (B-190). */}
      {/* Wygląd „fiolet” (D-260, makieta 02): pigułki - wybrana wypełniona kolorem przycisku głównego, pozostałe z obrysem. */}
      <div role="group" aria-label="Pokaż moduły" className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`min-h-11 shrink-0 rounded-pill border px-4 py-2 font-semibold transition-colors ${FOCUS_RING} ${
              tab === t.key ? 'border-accent-solid bg-accent-solid text-white' : 'border-border text-muted hover:border-border-strong hover:text-ink'
            }`}
          >
            {t.label} ({counts[t.key]})
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        tab === 'overdue' && category === 'all' ? (
          // Pusta zakładka „Zaległe” to dobra wiadomość, nie brak wyników (B-190).
          <EmptyState icon={Library} title="Brak zaległych modułów" description="Wszystko na czas. Tak trzymaj!" />
        ) : (
          // Bez przypisań lista się nie pokazuje (EmployeeHome) - tu zawsze pusty wynik filtra.
          <EmptyState icon={Library} title="Brak modułów w tym widoku" description="Zmień filtr albo kategorię, żeby zobaczyć pozostałe szkolenia." />
        )
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((course) => (
            <CourseCard key={course.assignmentId} course={course} contentBase={contentBase} />
          ))}
        </div>
      )}
    </section>
  );
}
