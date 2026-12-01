'use client';

import { useCallback, useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import PageHeader from '@/components/ui/PageHeader';
import type { DepartmentOption } from '@/lib/users-types';
import type { AssignCourseResult, CourseAssignmentOverview } from '@/lib/assignment-types';
import AssignCourseModal, { assignSummary } from './AssignCourseModal';
import CourseAssignmentsPanel from './CourseAssignmentsPanel';
import LearningPathsSection from './LearningPathsSection';

/** Przypisania kursów (D-232): lista kursów z licznikami dla organizacji, przypisanie, osoby przy kursie. */
export default function AssignmentsPageClient() {
  const [courses, setCourses] = useState<CourseAssignmentOverview[] | null>(null);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<CourseAssignmentOverview | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Klucz panelu osób: po przypisaniu panel otwartego kursu ładuje się od nowa.
  const [panelVersion, setPanelVersion] = useState(0);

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
      <PageHeader title="Przypisania kursów" subtitle="Przypisz kursy osobom, działom albo całej firmie i ustaw termin." />

      {notice && (
        <p role="status" className="mb-4 rounded-btn bg-success-soft px-3 py-2 text-sm text-success-ink">
          {notice}
        </p>
      )}
      {loadError && (
        <p role="alert" className="mb-4 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
          {loadError}
        </p>
      )}
      {courses === null && !loadError && <p className="text-sm text-muted">Ładowanie kursów…</p>}

      {courses && (
        <LearningPathsSection
          courses={courses}
          departments={departments}
          onAssigned={(message) => {
            setNotice(message);
            setPanelVersion((value) => value + 1);
            void loadCourses();
          }}
        />
      )}

      {courses && <h2 className="mb-3 text-lg font-bold">Kursy</h2>}
      <div className="space-y-3">
        {courses?.map((course) => {
          const open = expanded === course.courseId;
          const panelId = `osoby-${course.courseId}`;
          return (
            <Card key={course.courseId} className="overflow-hidden p-0">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <h3 className="font-bold">{course.title}</h3>
                  <p className="mt-0.5 text-sm text-muted">
                    {course.durationMinutes} min · przypisania: {course.assigned} · ukończone: {course.completed}
                    {course.overdue > 0 && <span className="font-semibold text-warning-ink"> · po terminie: {course.overdue}</span>}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setExpanded(open ? null : course.courseId)}>
                    {open ? 'Ukryj osoby' : 'Osoby'}
                  </Button>
                  <Button
                    onClick={() => {
                      setNotice(null);
                      setAssigning(course);
                    }}
                  >
                    Przypisz
                  </Button>
                </div>
              </div>
              {open && (
                <div id={panelId} className="border-t border-border">
                  <CourseAssignmentsPanel key={panelVersion} courseId={course.courseId} onChanged={() => void loadCourses()} />
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {assigning && (
        <AssignCourseModal course={assigning} departments={departments} onClose={() => setAssigning(null)} onAssigned={handleAssigned} />
      )}
    </>
  );
}
