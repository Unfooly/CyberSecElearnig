'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from '@/components/icons';
import Button from '@/components/ui/Button';
import PageHeader from '@/components/ui/PageHeader';
import Tabs from '@/components/ui/Tabs';
import type { DepartmentOption } from '@/lib/users-types';
import type { AssignCourseResult, CourseAssignmentOverview } from '@/lib/assignment-types';
import AssignCourseModal, { assignSummary } from './AssignCourseModal';
import CourseAssignmentsPanel from './CourseAssignmentsPanel';
import CourseAssignmentsTable from './CourseAssignmentsTable';
import LearningPathsSection from './LearningPathsSection';

/** Przypisania (D-232, układ D-303): ścieżki, lista kursów z licznikami dla organizacji, przypisanie, osoby przy kursie. */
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

  return (
    <>
      <PageHeader
        title="Przypisania"
        actions={
          <Button icon={<Plus aria-hidden="true" size={16} strokeWidth={2.4} />} disabled={!courses || courses.length === 0} onClick={() => {
              setTab('sciezki');
              setNewPathRequest((value) => value + 1);
            }}>
            Nowa ścieżka
          </Button>
        }
      />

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
        <Tabs
          label="Przypisania"
          value={tab}
          onChange={setTab}
          items={[
            { key: 'sciezki', label: 'Ścieżki', count: pathCount },
            { key: 'kursy', label: 'Kursy', count: courses.length },
          ]}
        />
      )}

      {/* Obie zakładki zamontowane (nieaktywna `hidden`): ścieżki trzymają stan edytora i liczbę do etykiety zakładki, a „Nowa ścieżka”
          z nagłówka działa także z zakładki „Kursy”. */}
      {courses && (
        <div hidden={tab !== 'sciezki'}>
          <LearningPathsSection
            courses={courses}
            departments={departments}
            newPathRequest={newPathRequest}
            onCount={setPathCount}
            onAssigned={(message) => {
              setNotice(message);
              setPanelVersion((value) => value + 1);
              void loadCourses();
            }}
          />
        </div>
      )}

      {courses && (
        <div hidden={tab !== 'kursy'}>
          <h2 className="sr-only">Kursy</h2>
          <CourseAssignmentsTable
            courses={courses}
            expanded={expanded}
            onToggle={(courseId) => setExpanded(expanded === courseId ? null : courseId)}
            onAssign={(course) => {
              setNotice(null);
              setAssigning(course);
            }}
            renderPanel={(course) => <CourseAssignmentsPanel key={panelVersion} courseId={course.courseId} onChanged={() => void loadCourses()} />}
          />
        </div>
      )}

      {assigning && (
        <AssignCourseModal course={assigning} departments={departments} onClose={() => setAssigning(null)} onAssigned={handleAssigned} />
      )}
    </>
  );
}
