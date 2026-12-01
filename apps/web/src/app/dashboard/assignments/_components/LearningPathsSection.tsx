'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import { plural } from '@/lib/plural';
import type { DepartmentOption } from '@/lib/users-types';
import type { AssignLearningPathResult, CourseAssignmentOverview, LearningPath } from '@/lib/assignment-types';
import LearningPathEditor from './LearningPathEditor';
import AssignPathModal, { pathAssignSummary } from './AssignPathModal';
import PathPeoplePanel from './PathPeoplePanel';

/** Ścieżki szkoleń (D-235): lista, tworzenie, edycja, usunięcie i przypisanie; osoby ze ścieżką i ich certyfikaty (D-236). */
export default function LearningPathsSection({
  courses,
  departments,
  onAssigned,
}: {
  courses: CourseAssignmentOverview[];
  departments: DepartmentOption[];
  onAssigned: (message: string) => void;
}) {
  const [paths, setPaths] = useState<LearningPath[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<LearningPath | 'new' | null>(null);
  const [assigning, setAssigning] = useState<LearningPath | null>(null);
  const [peopleOf, setPeopleOf] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/learning-paths');
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data)) {
        setError(data?.message ?? 'Nie udało się pobrać ścieżek.');
        return;
      }
      setError(null);
      setPaths(data as LearningPath[]);
    } catch {
      setError('Nie udało się połączyć z serwerem.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(path: LearningPath) {
    if (!window.confirm(`Usunąć ścieżkę „${path.name}”? Przypisane już kursy i wydane certyfikaty zostaną bez zmian.`)) return;
    const response = await fetch(`/api/learning-paths/${encodeURIComponent(path.id)}`, { method: 'DELETE' }).catch(() => null);
    if (!response?.ok) {
      setError('Nie udało się usunąć ścieżki.');
      return;
    }
    void load();
  }

  function handleAssigned(result: AssignLearningPathResult) {
    setAssigning(null);
    onAssigned(pathAssignSummary(result));
  }

  return (
    <section aria-labelledby="sciezki-title" className="mb-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="sciezki-title" className="text-lg font-bold">
            Ścieżki szkoleń
          </h2>
          <p className="text-sm text-muted">Zestaw kursów z terminami, np. dla nowych pracowników - przypisujesz go jednym kliknięciem.</p>
        </div>
        <Button variant="secondary" icon={<Plus aria-hidden="true" size={16} />} disabled={courses.length === 0} onClick={() => setEditing('new')}>
          Nowa ścieżka
        </Button>
      </div>

      {error && (
        <p role="alert" className="mb-3 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {paths?.length === 0 && <p className="text-sm text-muted">Nie masz jeszcze żadnej ścieżki.</p>}

      <div className="grid gap-3 md:grid-cols-2">
        {paths?.map((path) => (
          <Card key={path.id} className="flex flex-col gap-3 p-5">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h3 className="font-bold">{path.name}</h3>
                {path.isBoardPath && <Pill tone="acc">NIS2 dla zarządu</Pill>}
              </div>
              {path.description && <p className="mt-0.5 text-sm text-muted">{path.description}</p>}
            </div>
            <ol className="space-y-1 text-sm">
              {path.courses.map((course, index) => (
                <li key={course.courseId} className="flex justify-between gap-3">
                  <span>
                    {index + 1}. {course.title}
                  </span>
                  <span className="whitespace-nowrap text-muted">
                    +{course.dueInDays} {plural(course.dueInDays, 'dzień', 'dni', 'dni')}
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-auto flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setAssigning(path)} aria-label={`Przypisz ścieżkę: ${path.name}`}>
                Przypisz
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setEditing(path)} aria-label={`Edytuj ścieżkę: ${path.name}`}>
                Edytuj
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void remove(path)} aria-label={`Usuń ścieżkę: ${path.name}`}>
                Usuń
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setPeopleOf((current) => (current === path.id ? null : path.id))}
                aria-expanded={peopleOf === path.id}
                aria-controls={`osoby-${path.id}`}
                aria-label={`Osoby i certyfikaty: ${path.name}`}
              >
                Osoby i certyfikaty
              </Button>
            </div>
            <div id={`osoby-${path.id}`} hidden={peopleOf !== path.id}>
              {peopleOf === path.id && <PathPeoplePanel pathId={path.id} pathName={path.name} />}
            </div>
          </Card>
        ))}
      </div>

      {editing && (
        <LearningPathEditor
          path={editing === 'new' ? null : editing}
          courses={courses}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
      {assigning && <AssignPathModal path={assigning} departments={departments} onClose={() => setAssigning(null)} onAssigned={handleAssigned} />}
    </section>
  );
}
