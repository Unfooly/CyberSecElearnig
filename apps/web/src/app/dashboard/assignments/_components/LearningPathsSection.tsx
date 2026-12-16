'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import { RowMenu } from '@/components/ui/RowList';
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
  newPathRequest = 0,
  newPathCourseIds,
  onPaths,
  query = '',
}: {
  courses: CourseAssignmentOverview[];
  departments: DepartmentOption[];
  onAssigned: (message: string) => void;
  /** Licznik kliknięć „Nowa ścieżka” w nagłówku strony - każda zmiana otwiera edytor nowej ścieżki. */
  newPathRequest?: number;
  /** Kursy, od których zaczyna się nowa ścieżka (zaznaczone na liście kursów, D-352). */
  newPathCourseIds?: readonly string[];
  /** Ścieżki po każdym wczytaniu - etykieta zakładki, kolumna i filtr listy kursów (D-352). Przekazuj stabilną funkcję (np. setter stanu). */
  onPaths?: (paths: LearningPath[]) => void;
  /** Fraza z paska nad listą (D-332): filtr po nazwie ścieżki i tytułach jej kursów, bez rozróżniania wielkości liter. */
  query?: string;
}) {
  const [paths, setPaths] = useState<LearningPath[] | null>(null);
  useEffect(() => {
    if (paths) onPaths?.(paths);
  }, [paths, onPaths]);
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

  // Ostatnio obsłużona wartość licznika - ustawiona przy montowaniu, więc ponowny montaż sekcji przy liczniku > 0 nie otwiera edytora sam.
  const handledRequest = useRef(newPathRequest);
  useEffect(() => {
    if (newPathRequest === handledRequest.current) return;
    handledRequest.current = newPathRequest;
    setEditing('new');
  }, [newPathRequest]);

  async function remove(path: LearningPath) {
    if (!window.confirm(`Usunąć ścieżkę „${path.name}”? Przypisane już kursy i wydane certyfikaty zostaną bez zmian.`)) return;
    const response = await fetch(`/api/learning-paths/${encodeURIComponent(path.id)}`, { method: 'DELETE' }).catch(() => null);
    if (!response?.ok) {
      setError('Nie udało się usunąć ścieżki.');
      return;
    }
    void load();
  }

  const needle = query.trim().toLocaleLowerCase('pl');
  const visible = (paths ?? []).filter(
    (path) =>
      !needle ||
      path.name.toLocaleLowerCase('pl').includes(needle) ||
      path.courses.some((course) => course.title.toLocaleLowerCase('pl').includes(needle)),
  );

  function handleAssigned(result: AssignLearningPathResult) {
    setAssigning(null);
    onAssigned(pathAssignSummary(result));
  }

  return (
    <section aria-labelledby="sciezki-title">
      {/* Makieta „przypisania”: karty ścieżek bez nagłówka sekcji - nazwa sekcji tylko dla czytnika ekranu; „Nowa ścieżka” w nagłówku strony. */}
      <h2 id="sciezki-title" className="sr-only">
        Ścieżki szkoleń
      </h2>

      {error && (
        <p role="alert" className="mb-3 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger-ink">
          {error}
        </p>
      )}
      {paths?.length === 0 && (
        // W ramce strony (D-332, tło `surface`) kafelek na `raised`, żeby nie zlewał się z tłem.
        <div className="rounded-card bg-raised px-6 py-5">
          <p className="font-bold text-ink">Nie masz jeszcze żadnej ścieżki</p>
          <p className="mt-1 text-sm text-muted">Ścieżka to zestaw kursów z terminami, np. dla nowych pracowników - przypisujesz go jednym kliknięciem.</p>
        </div>
      )}

      {needle && paths && paths.length > 0 && visible.length === 0 && (
        <p className="px-1 py-6 text-center text-sm text-muted">Brak ścieżek pasujących do „{query.trim()}”.</p>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {visible.map((path) => (
          <Card key={path.id} className="flex flex-col gap-4 p-6">
            {/* Opis ścieżki tylko w edytorze (makieta bez opisu na karcie; opis seeda demo to znacznik techniczny, nie treść dla admina). */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="text-[17px] font-bold">{path.name}</h3>
              {path.isBoardPath && <Pill tone="acc">NIS2 dla zarządu</Pill>}
            </div>
            <ol className="space-y-2 text-[15px]">
              {path.courses.map((course, index) => (
                <li key={course.courseId} className="flex justify-between gap-3">
                  <span className="min-w-0">
                    {index + 1}. {course.title}
                  </span>
                  <span className="whitespace-nowrap text-muted tabular-nums">
                    +{course.dueInDays} {plural(course.dueInDays, 'dzień', 'dni', 'dni')}
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-auto flex items-center gap-2 pt-2">
              <div className="flex flex-1 flex-wrap gap-2">
                {/* D-314: akcje karty neutralne - pełny fiolet tylko w głównym CTA strony. */}
                <Button size="sm" variant="secondary" onClick={() => setAssigning(path)} aria-label={`Przypisz ścieżkę: ${path.name}`}>
                  Przypisz
                </Button>
                <Button size="sm" variant="soft" onClick={() => setEditing(path)} aria-label={`Edytuj ścieżkę: ${path.name}`}>
                  Edytuj
                </Button>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => setPeopleOf((current) => (current === path.id ? null : path.id))}
                  aria-expanded={peopleOf === path.id}
                  aria-controls={`osoby-sciezki-${path.id}`}
                  aria-label={`Osoby i certyfikaty: ${path.name}`}
                >
                  Osoby i certyfikaty
                </Button>
              </div>
              <RowMenu label={`ścieżka ${path.name}`} items={[{ label: 'Usuń ścieżkę', danger: true, onSelect: () => void remove(path) }]} />
            </div>
            <div id={`osoby-sciezki-${path.id}`} hidden={peopleOf !== path.id}>
              {peopleOf === path.id && <PathPeoplePanel pathId={path.id} pathName={path.name} />}
            </div>
          </Card>
        ))}
      </div>

      {editing && (
        <LearningPathEditor
          path={editing === 'new' ? null : editing}
          initialCourseIds={newPathCourseIds}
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
