'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from '@/components/icons';
import Button from '@/components/ui/Button';
import { SearchInput, SelectField } from '@/components/ui/Fields';
import { Pagination } from '@/components/ui/ListControls';
import PageHeader from '@/components/ui/PageHeader';
import { TABLE_FRAME, TableFooter, TableToolbar, rangeLabel } from '@/components/ui/Table';
import Tabs from '@/components/ui/Tabs';
import { categoryLabel } from '@/lib/course-categories';
import { plural } from '@/lib/plural';
import type { DepartmentOption } from '@/lib/users-types';
import type { AssignCourseResult, CourseAssignmentOverview, LearningPath } from '@/lib/assignment-types';
import AssignCourseModal, { assignSummary } from './AssignCourseModal';
import CourseAssignmentsPanel from './CourseAssignmentsPanel';
import CourseAssignmentsTable from './CourseAssignmentsTable';
import LearningPathsSection from './LearningPathsSection';
import RemindModal, { reminderSummary } from './RemindModal';
import TrainingStats from './TrainingStats';

const COURSES_PAGE_SIZE = 8;
const COURSE_SEARCH_ID = 'szkolenia-szukaj-kursu';
/** Opcja filtra ścieżek „Bez ścieżki” (identyfikatory ścieżek nie zaczynają się od „-”). */
const NO_PATH = '-bez';

export interface CourseFilters {
  query: string;
  status: '' | 'po-terminie' | 'bez-przypisan';
  /** Id ścieżki, `NO_PATH` albo puste = wszystkie. */
  path: string;
  category: string;
}
export const NO_FILTERS: CourseFilters = { query: '', status: '', path: '', category: '' };

/**
 * Kursy po frazie (tytuł kursu albo nazwa jego ścieżki - kod kategorii nie jest widoczny w tabeli), ścieżce, kategorii i statusie. Lista jest
 * w całości po stronie klienta (API zwraca wszystkie kursy).
 */
export function filterCourses(
  courses: readonly CourseAssignmentOverview[],
  paths: readonly LearningPath[],
  { query, status, path, category }: CourseFilters,
): CourseAssignmentOverview[] {
  const needle = query.trim().toLocaleLowerCase('pl');
  return courses.filter((course) => {
    const own = paths.filter((item) => item.courses.some((pathCourse) => pathCourse.courseId === course.courseId));
    if (needle && ![course.title, ...own.map((item) => item.name)].some((text) => text.toLocaleLowerCase('pl').includes(needle))) return false;
    if (path && (path === NO_PATH ? own.length > 0 : !own.some((item) => item.id === path))) return false;
    if (category && course.category !== category) return false;
    if (status === 'po-terminie') return course.overdue > 0;
    if (status === 'bez-przypisan') return course.assigned === 0;
    return true;
  });
}

/**
 * Szkolenia (D-232, układ wg makiety „new desig” D-352): zakładki Ścieżki/Kursy, karty z sumami, jedna ramka z szukaniem i filtrami nad listą
 * kursów albo ścieżkami; przypisanie, osoby przy kursie, ścieżki i przypomnienie osobom po terminie.
 */
export default function AssignmentsPageClient() {
  const [courses, setCourses] = useState<CourseAssignmentOverview[] | null>(null);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Kurs do przypisania; 'wybor' = kurs wybiera się w oknie („Przypisz kurs” w nagłówku).
  const [assigning, setAssigning] = useState<CourseAssignmentOverview | 'wybor' | null>(null);
  // Przypomnienie: kursy, których dotyczy; 'wszystkie' = karta „Po terminie”.
  const [reminding, setReminding] = useState<CourseAssignmentOverview[] | 'wszystkie' | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Klucz panelu osób: po przypisaniu panel otwartego kursu ładuje się od nowa.
  const [panelVersion, setPanelVersion] = useState(0);
  // „Nowa ścieżka” otwiera edytor w sekcji ścieżek (licznik - każde kliknięcie to nowe otwarcie), pusty albo z wybranymi kursami.
  const [newPath, setNewPath] = useState<{ request: number; courseIds: string[] }>({ request: 0, courseIds: [] });
  // Na starcie „Kursy” - codzienna praca to przypisanie kursu; ścieżki obok.
  const [tab, setTab] = useState<'sciezki' | 'kursy'>('kursy');
  const [paths, setPaths] = useState<LearningPath[] | null>(null);
  // Szukanie osobno w każdej zakładce (przełączenie nie gubi frazy drugiej); filtry i strona - tylko lista kursów.
  const [filters, setFilters] = useState<CourseFilters>(NO_FILTERS);
  const [pathQuery, setPathQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const loadCourses = useCallback(async () => {
    try {
      const response = await fetch('/api/course-assignments/courses');
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data)) {
        setLoadError(data?.message ?? 'Nie udało się pobrać kursów.');
        return;
      }
      setLoadError(null);
      setCourses(data as CourseAssignmentOverview[]);
    } catch {
      setLoadError('Nie udało się połączyć z serwerem.');
    }
  }, []);

  useEffect(() => {
    void loadCourses();
    (async () => {
      try {
        const response = await fetch('/api/users/departments');
        const data = await response.json().catch(() => null);
        if (response.ok && Array.isArray(data)) setDepartments(data as DepartmentOption[]);
      } catch {
        // bez listy działów zostaje przypisanie wszystkim albo osobom
      }
    })();
  }, [loadCourses]);

  function handleAssigned(result: AssignCourseResult, courseId: string) {
    setNotice(assignSummary(result));
    setExpanded(courseId);
    setAssigning(null);
    setPanelVersion((value) => value + 1);
    void loadCourses();
  }

  function openNewPath(courseIds: string[]) {
    setTab('sciezki');
    setNewPath((current) => ({ request: current.request + 1, courseIds }));
  }

  function openReminder(target: CourseAssignmentOverview[] | 'wszystkie') {
    setNotice(null);
    setReminding(target);
  }

  // Zmiana frazy, filtra albo strony: od strony 1 (poza zmianą strony), bez rozwiniętego panelu osób i bez zaznaczeń - kurs mógł wypaść
  // z widoku, a akcja zbiorcza nie może objąć czegoś, czego nie widać.
  function changeCourseView(next: Partial<CourseFilters> & { page?: number }) {
    const { page: nextPage, ...changed } = next;
    setFilters((current) => ({ ...current, ...changed }));
    setPage(nextPage ?? 1);
    setExpanded(null);
    setSelected(new Set());
  }

  const filtered = courses ? filterCourses(courses, paths ?? [], filters) : [];
  const pages = Math.max(1, Math.ceil(filtered.length / COURSES_PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * COURSES_PAGE_SIZE, currentPage * COURSES_PAGE_SIZE);
  const isFiltered = filters.query.trim() !== '' || filters.status !== '' || filters.path !== '' || filters.category !== '';
  const categories = [...new Set((courses ?? []).map((course) => course.category))].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b), 'pl'));
  const marked = visible.filter((course) => selected.has(course.courseId));
  const noCourses = !courses || courses.length === 0;

  return (
    <div className="[--r-card:12px]">
      <PageHeader
        large
        title="Szkolenia"
        info="Liczby obejmują aktywne przypisania w organizacji, także kursy zaczęte samodzielnie. Przypomnienie to jeden mail z listą zaległych szkoleń, najwyżej raz dziennie na osobę."
        subtitle="Zarządzanie ścieżkami edukacyjnymi, przypisywaniem kursów i terminowością zespołu"
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Plus aria-hidden="true" size={16} strokeWidth={2.4} />}
              disabled={noCourses}
              onClick={() => {
                setNotice(null);
                setAssigning('wybor');
              }}
            >
              Przypisz kurs
            </Button>
            <Button icon={<Plus aria-hidden="true" size={16} strokeWidth={2.4} />} disabled={noCourses} onClick={() => openNewPath([])}>
              Nowa ścieżka
            </Button>
          </>
        }
      />

      <Tabs
        accentActive
        label="Szkolenia"
        value={tab}
        onChange={setTab}
        items={[
          { key: 'sciezki', label: 'Ścieżki', count: paths?.length ?? '–' },
          { key: 'kursy', label: 'Kursy', count: courses?.length ?? '–' },
        ]}
      />

      <TrainingStats courses={courses} pathCount={paths?.length ?? null} onRemind={() => openReminder('wszystkie')} />

      {notice && (
        <p role="status" className="mb-4 rounded-btn bg-success-soft px-3 py-2 text-sm font-semibold text-success-ink">
          {notice}
        </p>
      )}
      {loadError && (
        <p role="alert" className="mb-4 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink">
          {loadError}
        </p>
      )}
      {courses === null && !loadError && <p className="text-sm text-muted">Ładowanie kursów…</p>}

      {courses && (
        <div className={TABLE_FRAME}>
          {/* Obie zakładki zamontowane (nieaktywna `hidden`): ścieżki trzymają stan edytora i listę do kolumny kursów, a „Nowa ścieżka”
              z nagłówka działa także z zakładki „Kursy”. */}
          <div hidden={tab !== 'sciezki'}>
            <TableToolbar>
              <form role="search" className="w-full sm:w-96" onSubmit={(event) => event.preventDefault()}>
                <SearchInput
                  value={pathQuery}
                  onChange={(event) => setPathQuery(event.target.value)}
                  placeholder="Szukaj ścieżki lub kursu…"
                  aria-label="Szukaj ścieżki po nazwie albo kursie"
                  maxLength={100}
                  autoComplete="off"
                  spellCheck={false}
                />
              </form>
            </TableToolbar>
            <div className="p-4 sm:p-5">
              <LearningPathsSection
                courses={courses}
                departments={departments}
                newPathRequest={newPath.request}
                newPathCourseIds={newPath.courseIds}
                onPaths={setPaths}
                query={pathQuery}
                onAssigned={(message) => {
                  setNotice(message);
                  setPanelVersion((value) => value + 1);
                  void loadCourses();
                }}
              />
            </div>
          </div>

          <div hidden={tab !== 'kursy'}>
            <h2 className="sr-only">Kursy</h2>
            <TableToolbar>
              <form role="search" className="w-full sm:w-96 xl:w-60 2xl:w-96" onSubmit={(event) => event.preventDefault()}>
                <SearchInput
                  id={COURSE_SEARCH_ID}
                  value={filters.query}
                  onChange={(event) => changeCourseView({ query: event.target.value })}
                  placeholder="Szukaj kursu lub ścieżki…"
                  aria-label="Szukaj kursu po tytule albo ścieżce"
                  maxLength={100}
                  autoComplete="off"
                  spellCheck={false}
                />
              </form>
              <div className="flex w-full flex-wrap gap-2.5 lg:w-auto [&>*]:w-full sm:[&>*]:w-auto [&_select]:max-w-full sm:[&_select]:max-w-[220px]">
                <SelectField aria-label="Filtruj kursy po ścieżce" value={filters.path} onChange={(event) => changeCourseView({ path: event.target.value })}>
                  <option value="">Wszystkie ścieżki</option>
                  {(paths ?? []).map((path) => (
                    <option key={path.id} value={path.id}>
                      {path.name}
                    </option>
                  ))}
                  <option value={NO_PATH}>Bez ścieżki</option>
                </SelectField>
                <SelectField
                  aria-label="Filtruj kursy po kategorii"
                  value={filters.category}
                  onChange={(event) => changeCourseView({ category: event.target.value })}
                >
                  <option value="">Kategoria: Wszystkie</option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {categoryLabel(category)}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  aria-label="Filtruj kursy po statusie"
                  value={filters.status}
                  onChange={(event) => changeCourseView({ status: event.target.value as CourseFilters['status'] })}
                >
                  <option value="">Status: Wszystkie</option>
                  <option value="po-terminie">Status: Po terminie</option>
                  <option value="bez-przypisan">Status: Bez przypisań</option>
                </SelectField>
              </div>
            </TableToolbar>
            {marked.length > 0 && (
              <div role="group" aria-label="Zaznaczone kursy" className="flex flex-wrap items-center gap-2.5 border-b border-border bg-raised px-4 py-3 sm:px-5">
                <p role="status" className="mr-auto text-sm font-semibold tabular-nums">
                  Zaznaczono: {marked.length} {plural(marked.length, 'kurs', 'kursy', 'kursów')}
                </p>
                <Button variant="secondary" disabled={marked.every((course) => course.overdue === 0)} onClick={() => openReminder(marked)}>
                  Przypomnij osobom po terminie
                </Button>
                <Button variant="secondary" onClick={() => openNewPath(marked.map((course) => course.courseId))}>
                  Utwórz ścieżkę
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setSelected(new Set());
                    document.getElementById(COURSE_SEARCH_ID)?.focus();
                  }}
                >
                  Odznacz
                </Button>
              </div>
            )}
            <CourseAssignmentsTable
              framed={false}
              courses={visible}
              paths={paths}
              expanded={expanded}
              selection={{ selected, onChange: setSelected, rowLabel: (course) => course.title }}
              onToggle={(courseId) => setExpanded(expanded === courseId ? null : courseId)}
              onAssign={(course) => {
                setNotice(null);
                setAssigning(course);
              }}
              onRemind={(course) => openReminder([course])}
              onNewPath={(course) => openNewPath([course.courseId])}
              renderPanel={(course) => <CourseAssignmentsPanel key={panelVersion} courseId={course.courseId} onChanged={() => void loadCourses()} />}
              empty={
                <div className="px-5 py-12 text-center">
                  <h3 className="text-base font-bold text-ink">{isFiltered ? 'Brak kursów pasujących do filtrów' : 'Brak kursów'}</h3>
                  {isFiltered && (
                    <>
                      <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">Zmień frazę albo filtry.</p>
                      <Button
                        variant="secondary"
                        className="mt-4"
                        onClick={() => {
                          changeCourseView(NO_FILTERS);
                          // Przycisk znika razem z pustym stanem - fokus na pole szukania, nie na <body>.
                          document.getElementById(COURSE_SEARCH_ID)?.focus();
                        }}
                      >
                        Pokaż wszystkie
                      </Button>
                    </>
                  )}
                </div>
              }
              footer={
                <TableFooter
                  summary={rangeLabel(currentPage, COURSES_PAGE_SIZE, visible.length, filtered.length, plural(filtered.length, 'kursu', 'kursów', 'kursów'))}
                  pagination={pages > 1 ? <Pagination page={currentPage} pages={pages} onPage={(next) => changeCourseView({ page: next })} label="Strony listy kursów" /> : undefined}
                />
              }
            />
          </div>
        </div>
      )}

      {assigning && (
        <AssignCourseModal
          course={assigning === 'wybor' ? null : assigning}
          courses={courses ?? []}
          departments={departments}
          onClose={() => setAssigning(null)}
          onAssigned={handleAssigned}
        />
      )}
      {reminding && (
        <RemindModal
          courses={reminding === 'wszystkie' ? null : reminding}
          onClose={() => setReminding(null)}
          onSent={(result) => {
            setReminding(null);
            setNotice(reminderSummary(result));
          }}
        />
      )}
    </div>
  );
}
