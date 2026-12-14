'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from '@/components/icons';
import Button from '@/components/ui/Button';
import { SearchInput, SelectField } from '@/components/ui/Fields';
import { Pagination } from '@/components/ui/ListControls';
import PageHeader from '@/components/ui/PageHeader';
import { TABLE_FRAME, TableFooter, rangeLabel } from '@/components/ui/Table';
import Tabs from '@/components/ui/Tabs';
import { plural } from '@/lib/plural';
import type { DepartmentOption } from '@/lib/users-types';
import type { AssignCourseResult, CourseAssignmentOverview } from '@/lib/assignment-types';
import AssignCourseModal, { assignSummary } from './AssignCourseModal';
import CourseAssignmentsPanel from './CourseAssignmentsPanel';
import CourseAssignmentsTable from './CourseAssignmentsTable';
import LearningPathsSection from './LearningPathsSection';
import TrainingStats from './TrainingStats';

const COURSES_PAGE_SIZE = 20;
type CourseFilter = '' | 'po-terminie';

const COURSE_SEARCH_ID = 'szkolenia-szukaj-kursu';

/**
 * Kursy po frazie (tylko tytuł - kod kategorii `EMAIL_SECURITY` nie jest widoczny w tabeli) i filtrze statusu - lista jest w całości po
 * stronie klienta (API zwraca wszystkie kursy).
 */
export function filterCourses(courses: readonly CourseAssignmentOverview[], query: string, filter: CourseFilter): CourseAssignmentOverview[] {
  const needle = query.trim().toLocaleLowerCase('pl');
  return courses.filter(
    (course) => (!needle || course.title.toLocaleLowerCase('pl').includes(needle)) && (filter !== 'po-terminie' || course.overdue > 0),
  );
}

/**
 * Szkolenia (dawniej „Przypisania”; D-232, układ D-332 wg makiety „new desig”): karty z sumami, w jednej ramce zakładki Ścieżki/Kursy
 * z szukaniem (i filtrem statusu kursów), lista kursów ze stopką i stronicowaniem; przypisanie, osoby przy kursie, ścieżki - bez zmian.
 */
export default function AssignmentsPageClient() {
  const [courses, setCourses] = useState<CourseAssignmentOverview[] | null>(null);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<CourseAssignmentOverview | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Klucz panelu osób: po przypisaniu panel otwartego kursu ładuje się od nowa.
  const [panelVersion, setPanelVersion] = useState(0);
  // „Nowa ścieżka” w nagłówku strony otwiera edytor w sekcji ścieżek (licznik - każde kliknięcie to nowe otwarcie).
  const [newPathRequest, setNewPathRequest] = useState(0);
  // Zakładki wg makiety „new desig” (D-314): na starcie „Kursy” - codzienna praca to przypisanie kursu; ścieżki obok.
  const [tab, setTab] = useState<'sciezki' | 'kursy'>('kursy');
  const [pathCount, setPathCount] = useState<number | null>(null);
  // Szukanie osobno w każdej zakładce (przełączenie nie gubi frazy drugiej); filtr statusu i strona - tylko lista kursów.
  const [courseQuery, setCourseQuery] = useState('');
  const [pathQuery, setPathQuery] = useState('');
  const [courseFilter, setCourseFilter] = useState<CourseFilter>('');
  const [page, setPage] = useState(1);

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

  function handleAssigned(result: AssignCourseResult) {
    setNotice(assignSummary(result));
    if (assigning) setExpanded(assigning.courseId);
    setAssigning(null);
    setPanelVersion((value) => value + 1);
    void loadCourses();
  }

  // Zmiana frazy, filtra albo strony: od strony 1 (poza zmianą strony) i bez rozwiniętego panelu osób - kurs mógł wypaść z widoku,
  // a panel nie powinien sam otworzyć się po powrocie.
  function changeCourseView(next: { query?: string; filter?: CourseFilter; page?: number }) {
    if (next.query !== undefined) setCourseQuery(next.query);
    if (next.filter !== undefined) setCourseFilter(next.filter);
    setPage(next.page ?? 1);
    setExpanded(null);
  }

  const filtered = courses ? filterCourses(courses, courseQuery, courseFilter) : [];
  const pages = Math.max(1, Math.ceil(filtered.length / COURSES_PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * COURSES_PAGE_SIZE, currentPage * COURSES_PAGE_SIZE);
  const courseFiltered = courseQuery.trim() !== '' || courseFilter !== '';

  return (
    <>
      <PageHeader
        title="Szkolenia"
        breadcrumbs={[{ label: 'Organizacja' }, { label: 'Szkolenia' }]}
        subtitle="Zarządzanie ścieżkami edukacyjnymi, przypisywaniem kursów i terminowością zespołu"
        actions={
          <Button
            icon={<Plus aria-hidden="true" size={16} strokeWidth={2.4} />}
            disabled={!courses || courses.length === 0}
            onClick={() => {
              setTab('sciezki');
              setNewPathRequest((value) => value + 1);
            }}
          >
            Nowa ścieżka
          </Button>
        }
      />

      <TrainingStats courses={courses} pathCount={pathCount} />

      {notice && (
        <p role="status" className="mb-4 rounded-btn bg-success-soft px-3 py-2 text-sm text-success-ink">
          {notice}
        </p>
      )}
      {loadError && (
        <p role="alert" className="mb-4 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger-ink">
          {loadError}
        </p>
      )}
      {courses === null && !loadError && <p className="text-sm text-muted">Ładowanie kursów…</p>}

      {courses && (
        // Jedna ramka (D-332): pasek z zakładkami po lewej i szukaniem (+ filtrem kursów) po prawej jest wspólny dla obu zakładek -
        // przełączenie zakładki nie montuje go od nowa (fokus zostaje na zakładce).
        <div className={TABLE_FRAME}>
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border px-4 sm:px-5">
            <Tabs
              label="Szkolenia"
              inline
              value={tab}
              onChange={setTab}
              items={[
                { key: 'sciezki', label: 'Ścieżki', count: pathCount },
                { key: 'kursy', label: 'Kursy', count: courses.length },
              ]}
            />
            <div className="flex w-full flex-wrap items-center gap-2.5 pb-3 pt-1 sm:w-auto sm:pt-3">
              {/* Telefon: szukanie na całą szerokość, filtr pod nim (obok siebie ucinały podpowiedź „Szukaj kursu…”). */}
              <form role="search" className="min-w-0 basis-full sm:basis-auto sm:w-64 sm:flex-none" onSubmit={(event) => event.preventDefault()}>
                {tab === 'kursy' ? (
                  <SearchInput
                    key="kursy"
                    id={COURSE_SEARCH_ID}
                    value={courseQuery}
                    onChange={(event) => changeCourseView({ query: event.target.value })}
                    placeholder="Szukaj kursu…"
                    aria-label="Szukaj kursu po tytule"
                    maxLength={100}
                    autoComplete="off"
                    spellCheck={false}
                  />
                ) : (
                  <SearchInput
                    key="sciezki"
                    value={pathQuery}
                    onChange={(event) => setPathQuery(event.target.value)}
                    placeholder="Szukaj ścieżki…"
                    aria-label="Szukaj ścieżki po nazwie albo kursie"
                    maxLength={100}
                    autoComplete="off"
                    spellCheck={false}
                  />
                )}
              </form>
              {tab === 'kursy' && (
                <SelectField
                  aria-label="Filtruj kursy po statusie"
                  value={courseFilter}
                  onChange={(event) => changeCourseView({ filter: event.target.value as CourseFilter })}
                  className="w-full sm:w-auto"
                >
                  <option value="">Status: Wszystkie</option>
                  <option value="po-terminie">Status: Po terminie</option>
                </SelectField>
              )}
            </div>
          </div>

          {/* Obie zakładki zamontowane (nieaktywna `hidden`): ścieżki trzymają stan edytora i liczbę do etykiety zakładki, a „Nowa ścieżka”
              z nagłówka działa także z zakładki „Kursy”. */}
          <div hidden={tab !== 'sciezki'} className="p-4 sm:p-5">
            <LearningPathsSection
              courses={courses}
              departments={departments}
              newPathRequest={newPathRequest}
              onCount={setPathCount}
              query={pathQuery}
              onAssigned={(message) => {
                setNotice(message);
                setPanelVersion((value) => value + 1);
                void loadCourses();
              }}
            />
          </div>

          <div hidden={tab !== 'kursy'}>
            <h2 className="sr-only">Kursy</h2>
            <CourseAssignmentsTable
              framed={false}
              courses={visible}
              expanded={expanded}
              onToggle={(courseId) => setExpanded(expanded === courseId ? null : courseId)}
              onAssign={(course) => {
                setNotice(null);
                setAssigning(course);
              }}
              renderPanel={(course) => <CourseAssignmentsPanel key={panelVersion} courseId={course.courseId} onChanged={() => void loadCourses()} />}
              empty={
                <div className="px-5 py-12 text-center">
                  <h3 className="text-base font-bold text-ink">{courseFiltered ? 'Brak kursów pasujących do filtrów' : 'Brak kursów'}</h3>
                  {courseFiltered && (
                    <>
                      <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">Zmień frazę albo status.</p>
                      <Button
                        variant="secondary"
                        className="mt-4"
                        onClick={() => {
                          changeCourseView({ query: '', filter: '' });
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
        <AssignCourseModal course={assigning} departments={departments} onClose={() => setAssigning(null)} onAssigned={handleAssigned} />
      )}
    </>
  );
}
