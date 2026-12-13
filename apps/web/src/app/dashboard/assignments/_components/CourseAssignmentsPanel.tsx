'use client';

import { useCallback, useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import Pill, { type PillTone } from '@/components/ui/Pill';
import { Table, Td, Th, Tr } from '@/components/ui/Table';
import { formatDateShort, isoToZonedInput, zonedInputToIso } from '@/lib/datetime';
import {
  ASSIGNMENT_SOURCE_LABEL,
  MAX_DUE_DAYS,
  endOfDayIso,
  sourceKey,
  sourceLabel,
  type AssignmentSource,
  type AssignmentStatus,
  type CourseAssignmentRow,
} from '@/lib/assignment-types';

// Kolejność opcji filtra źródła: jak w etykietach, „Brak danych” na końcu.
const SOURCE_ORDER: (AssignmentSource | 'NONE')[] = [...(Object.keys(ASSIGNMENT_SOURCE_LABEL) as AssignmentSource[]), 'NONE'];

const STATUS: Record<AssignmentStatus, { label: string; tone: PillTone }> = {
  NOT_STARTED: { label: 'Nierozpoczęty', tone: 'off' },
  IN_PROGRESS: { label: 'W trakcie', tone: 'acc' },
  COMPLETED: { label: 'Ukończony', tone: 'ok' },
  OVERDUE: { label: 'Po terminie', tone: 'warn' },
};

const isOverdue = (row: CourseAssignmentRow, now: number) =>
  row.status === 'OVERDUE' || (row.status !== 'COMPLETED' && row.dueDate !== null && new Date(row.dueDate).getTime() < now);

/**
 * Osoby z przypisanym kursem: status, termin, zmiana terminu i cofnięcie (D-232), źródło przypisania z filtrem (D-247). Źródło pokazujemy
 * tak, jak podaje je API - przy wyłączonych wynikach imiennych źródła automatyczne są już scalone w „Automatycznie”.
 */
export default function CourseAssignmentsPanel({ courseId, onChanged }: { courseId: string; onChanged: () => void }) {
  const [rows, setRows] = useState<CourseAssignmentRow[] | null>(null);
  const [sourceFilter, setSourceFilter] = useState<AssignmentSource | 'NONE' | 'ALL'>('ALL');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; date: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const now = Date.now();

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch(`/api/course-assignments?courseId=${encodeURIComponent(courseId)}`);
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data)) {
        setError(data?.message ?? 'Nie udało się pobrać listy osób.');
        return;
      }
      setRows(data as CourseAssignmentRow[]);
      // Po przeładowaniu filtr wraca do „Wszystkie” - wybór sprzed zmiany nie ożywa po cichu, gdy źródło znów się pojawi.
      setSourceFilter('ALL');
    } catch {
      setError('Nie udało się połączyć z serwerem.');
    }
  }, [courseId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function mutate(id: string, init: RequestInit): Promise<void> {
    setBusyId(id);
    setError(null);
    try {
      const response = await fetch(`/api/course-assignments/${encodeURIComponent(id)}`, init);
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.message ?? 'Nie udało się zapisać zmiany.');
        return;
      }
      setEditing(null);
      await load();
      onChanged();
    } catch {
      setError('Nie udało się połączyć z serwerem.');
    } finally {
      setBusyId(null);
    }
  }

  function saveDueDate(id: string, date: string) {
    const dueDate = date ? endOfDayIso(date, (local) => zonedInputToIso(local)) : null;
    if (date && (!dueDate || new Date(dueDate).getTime() <= Date.now())) {
      setError('Wybierz termin od dziś wzwyż.');
      return;
    }
    void mutate(id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dueDate }) });
  }

  function withdraw(row: CourseAssignmentRow) {
    const name = [row.firstName, row.lastName].filter(Boolean).join(' ') || row.email;
    const question =
      row.status === 'NOT_STARTED'
        ? `Cofnąć kurs dla: ${name}? Kurs zniknie z listy tej osoby.`
        : `Cofnąć obowiązek dla: ${name}? Kurs jest rozpoczęty - zostanie jako dobrowolny, postęp się nie zmieni.`;
    if (!window.confirm(question)) return;
    void mutate(row.assignmentId, { method: 'DELETE' });
  }

  if (rows === null && !error) {
    return <p className="px-5 py-4 text-sm text-muted">Ładowanie listy osób…</p>;
  }

  // Filtr tylko z wartościami obecnymi na liście; wybór, którego już nie ma (np. po cofnięciu), działa jak „Wszystkie”.
  const counts = new Map<AssignmentSource | 'NONE', number>();
  for (const row of rows ?? []) counts.set(sourceKey(row), (counts.get(sourceKey(row)) ?? 0) + 1);
  const presentSources = SOURCE_ORDER.filter((key) => counts.has(key));
  const activeFilter = sourceFilter !== 'ALL' && counts.has(sourceFilter) ? sourceFilter : 'ALL';
  const shown = rows ? (activeFilter === 'ALL' ? rows : rows.filter((row) => sourceKey(row) === activeFilter)) : null;

  return (
    <div>
      {error && (
        <p role="alert" className="mx-5 my-3 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {rows && rows.length === 0 && <p className="px-5 py-4 text-sm text-muted">Nikt nie ma jeszcze tego kursu.</p>}
      {rows && presentSources.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
          <label htmlFor={`source-filter-${courseId}`} className="font-medium text-ink-2">
            Źródło
          </label>
          <select
            id={`source-filter-${courseId}`}
            value={activeFilter}
            onChange={(event) => setSourceFilter(event.target.value as AssignmentSource | 'NONE' | 'ALL')}
            className="h-9 rounded-btn border border-border-strong bg-surface px-2 text-sm font-medium focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            <option value="ALL">Wszystkie ({rows.length})</option>
            {presentSources.map((key) => (
              <option key={key} value={key}>
                {sourceLabel(key)} ({counts.get(key)})
              </option>
            ))}
          </select>
          <p aria-live="polite" className="text-muted">
            Pokazano {shown?.length ?? 0} z {rows.length}
          </p>
        </div>
      )}
      {shown && shown.length > 0 && (
        <Table>
          <thead>
            <tr>
              <Th>Osoba</Th>
              <Th>Dział</Th>
              <Th>Status</Th>
              <Th>Termin</Th>
              <Th>Źródło</Th>
              <Th className="text-right">Akcje</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const status = isOverdue(row, now) ? STATUS.OVERDUE : STATUS[row.status];
              const name = [row.firstName, row.lastName].filter(Boolean).join(' ') || row.email;
              const isEditing = editing?.id === row.assignmentId;
              const done = row.status === 'COMPLETED';
              // Kurs wybrany samodzielnie (bez obowiązku i terminu) - nie ma czego cofać (API: 409).
              const voluntary = !row.mandatory && row.dueDate === null;
              return (
                <Tr key={row.assignmentId}>
                  <Td>
                    <div className="font-semibold">{name}</div>
                    <div className="text-xs text-muted">{row.email}</div>
                  </Td>
                  <Td className="text-sm">{row.departmentName ?? '-'}</Td>
                  <Td>
                    <Pill tone={status.tone} dot>
                      {status.label}
                    </Pill>
                    {row.mandatory && <span className="ml-2 text-xs font-semibold text-muted">obowiązkowy</span>}
                  </Td>
                  <Td className="text-sm">
                    {isEditing ? (
                      <input
                        type="date"
                        aria-label={`Nowy termin: ${name}`}
                        value={editing.date}
                        min={isoToZonedInput(new Date()).slice(0, 10)}
                        max={isoToZonedInput(new Date(now + MAX_DUE_DAYS * 24 * 60 * 60 * 1000)).slice(0, 10)}
                        onChange={(event) => setEditing({ id: row.assignmentId, date: event.target.value })}
                        className="h-8 rounded-btn border border-border-strong bg-surface px-2 text-sm"
                      />
                    ) : done && row.completedAt ? (
                      `ukończony ${formatDateShort(row.completedAt)}`
                    ) : row.dueDate ? (
                      formatDateShort(row.dueDate)
                    ) : (
                      'bez terminu'
                    )}
                  </Td>
                  <Td className="text-sm">{sourceLabel(sourceKey(row))}</Td>
                  <Td className="text-right">
                    {!done && (
                      <div className="flex justify-end gap-2">
                        {isEditing ? (
                          <>
                            <Button size="sm" disabled={busyId === row.assignmentId} onClick={() => saveDueDate(row.assignmentId, editing.date)}>
                              Zapisz
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                              Anuluj
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label={`Zmień termin: ${name}`}
                              onClick={() =>
                                setEditing({ id: row.assignmentId, date: row.dueDate ? isoToZonedInput(row.dueDate).slice(0, 10) : '' })
                              }
                            >
                              Termin
                            </Button>
                            {!voluntary && (
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Cofnij przypisanie: ${name}`}
                                disabled={busyId === row.assignmentId}
                                onClick={() => withdraw(row)}
                              >
                                Cofnij
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </div>
  );
}
