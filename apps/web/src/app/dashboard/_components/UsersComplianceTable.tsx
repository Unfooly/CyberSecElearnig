'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComplianceStatus, UsersStatusResponse, UsersStatusSortField } from '@/lib/dashboard-types';
import type { TrainingProgress } from '@/lib/dashboard-standing-types';
import { formatDateTime } from '@/lib/datetime';
import { Users } from '@/components/icons';
import { SearchInput, SelectField } from '@/components/ui/Fields';
import Link from 'next/link';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import InitialsAvatar, { initialsFrom } from '@/components/ui/InitialsAvatar';
import Pill, { type PillTone } from '@/components/ui/Pill';
import ProgressBar, { type ProgressTone } from '@/components/ui/ProgressBar';
import { Table, Td, Th, Tr } from '@/components/ui/Table';
import InfoTip from '@/components/ui/InfoTip';
import { SOFT_BUTTON } from './DashCard';

function toneForPercent(value: number): ProgressTone {
  if (value === 100) return 'success';
  if (value < 50) return 'warning';
  return 'accent';
}

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

export interface DepartmentFilterOption {
  id: string;
  name: string;
}

const STATUS_BADGES: Record<ComplianceStatus, { label: string; tone: PillTone }> = {
  COMPLIANT: { label: 'Zgodny', tone: 'ok' },
  OVERDUE: { label: 'Zaległości', tone: 'warn' },
  IN_PROGRESS: { label: 'W trakcie', tone: 'acc' },
  NO_ASSIGNMENTS: { label: 'Brak przypisań', tone: 'off' },
};

const COLUMNS: { label: string; field: UsersStatusSortField | null }[] = [
  { label: 'Pracownik', field: 'name' },
  { label: 'Dział', field: 'department' },
  { label: 'Postęp', field: 'completion' },
  { label: 'Ostatnia aktywność', field: 'lastActivity' },
  { label: 'Status', field: null },
];

const PROGRESS_SEGMENTS: { key: keyof TrainingProgress; label: string; fill: string }[] = [
  { key: 'completed', label: 'ukończyło', fill: 'bg-success' },
  { key: 'inProgress', label: 'w trakcie', fill: 'bg-accent' },
  { key: 'notStarted', label: 'nie rozpoczęło', fill: 'bg-muted' },
  { key: 'withoutMandatory', label: 'bez obowiązkowych szkoleń', fill: 'bg-border-strong' },
];

/** Zbiorczy postęp szkoleń obowiązkowych (D-350): pasek i legenda z liczbami osób, bez nazwisk - widoczne bez „Pokaż osoby”. */
function ProgressSummary({ progress }: { progress: TrainingProgress }) {
  // „Bez obowiązkowych” tylko, gdy ktoś taki jest - pozostałe trzy stany zawsze, także z zerem.
  const segments = PROGRESS_SEGMENTS.filter(({ key }) => key !== 'withoutMandatory' || progress[key] > 0);
  return (
    <div className="mt-5">
      <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {segments.map(({ key, fill }) => progress[key] > 0 && <span key={key} data-segment={key} className={`min-w-1 ${fill}`} style={{ flexGrow: progress[key] }} />)}
      </div>
      <ul aria-label="Postęp szkoleń obowiązkowych: liczba osób" className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-muted">
        {segments.map(({ key, label, fill }) => (
          <li key={key} className="flex items-center gap-2">
            <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${fill}`} />
            {progress[key]} {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Status pracowników (D-279): imiona, e-maile i postęp każdej osoby - na tych samych zasadach co „Pokaż osoby” (RiskPeople, D-230).
// Dane pobieramy DOPIERO na wyraźne kliknięcie, bo każde otwarcie (i każda strona tabeli) zapisuje się w dzienniku wyników osobowych;
// bez włączonych wyników osobowych API zwraca 403 PERSONAL_RESULTS_DISABLED - pokazujemy, gdzie je włączyć.
export default function UsersComplianceTable({
  departments,
  progress,
}: {
  departments: DepartmentFilterOption[];
  /** Zbiorczy postęp (GET /dashboard/standing); brak danych = karta bez paska. */
  progress?: TrainingProgress;
}) {
  const [opened, setOpened] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [personalDisabled, setPersonalDisabled] = useState(false);
  const [data, setData] = useState<UsersStatusResponse | null>(null);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [sortBy, setSortBy] = useState<UsersStatusSortField>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Odpowiedź starszego, wolniejszego żądania nie może nadpisać nowszej.
  const latestRequestId = useRef(0);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [searchInput]);

  const load = useCallback(async () => {
    const requestId = latestRequestId.current + 1;
    latestRequestId.current = requestId;
    setIsLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
        sortBy,
        sortDir,
      });
      if (search.trim()) {
        params.set('search', search.trim());
      }
      if (departmentId) {
        params.set('departmentId', departmentId);
      }
      const response = await fetch(`/api/dashboard/users-status?${params.toString()}`);
      if (requestId !== latestRequestId.current) {
        return;
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { code?: string } | null;
        if (requestId !== latestRequestId.current) {
          return;
        }
        if (body?.code === 'PERSONAL_RESULTS_DISABLED') {
          setData(null);
          setPersonalDisabled(true);
          setOpened(false);
          return;
        }
        setLoadError('Nie udało się załadować statusu pracowników.');
        return;
      }
      const body = (await response.json()) as UsersStatusResponse;
      if (requestId !== latestRequestId.current) {
        return;
      }
      setData(body);
    } catch {
      if (requestId === latestRequestId.current) {
        setLoadError('Nie udało się połączyć z serwerem.');
      }
    } finally {
      if (requestId === latestRequestId.current) {
        setIsLoading(false);
      }
    }
  }, [page, search, departmentId, sortBy, sortDir]);

  useEffect(() => {
    if (opened) void load();
  }, [load, opened]);

  function toggleSort(field: UsersStatusSortField) {
    if (field === sortBy) {
      setSortDir((current) => (current === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'completion' || field === 'lastActivity' ? 'desc' : 'asc');
    }
    setPage(1);
  }

  const total = data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const items = data?.items ?? [];
  const isFiltered = search.trim() !== '' || departmentId !== '';

  return (
    <section
      className="card-surface h-full rounded-card border border-border bg-surface shadow-card"
      aria-labelledby="users-status-heading"
    >
      {/* Nagłówek jak w kartach dashboardu (makieta „new desig” Zgodność, D-314): tytuł z dymkiem „i” i szary podtytuł. Lista jest za
          przyciskiem „Pokaż osoby” (dane osobowe, każde otwarcie w dzienniku - D-279), więc przed kliknięciem karta pokazuje opis i przycisk. */}
      <div className={`p-5 sm:p-6 ${opened ? 'border-b border-border' : ''}`}>
        <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1">
          {/* tabIndex=-1: po „Pokaż osoby” przycisk znika, fokus przechodzi na nagłówek sekcji (nie na <body>). */}
          <h2 ref={headingRef} tabIndex={-1} id="users-status-heading" className="text-lg font-semibold leading-tight tracking-[-0.01em] focus:outline-none">
            Status pracowników
          </h2>
          <InfoTip label="Status pracowników: zasady">
            Imiona, e-maile i postęp każdej osoby. Wymaga włączonych wyników osobowych, każde otwarcie zapisuje się w dzienniku.
          </InfoTip>
        </div>
        <p className="mt-0.5 text-sm text-muted">Postęp szkoleń obowiązkowych każdej osoby</p>
        {progress && Object.values(progress).some((count) => count > 0) && <ProgressSummary progress={progress} />}
        {!opened && !personalDisabled && (
          <div className="mt-5 flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-4 py-8 text-center print:hidden">
            <Users size={22} strokeWidth={1.75} aria-hidden="true" className="text-muted" />
            <p className="max-w-sm text-[13px] text-muted">Lista osób z postępem i ostatnią aktywnością. Otwarcie zapisuje się w dzienniku wyników osobowych.</p>
            <button
              type="button"
              onClick={() => {
                setIsLoading(true); // bez mignięcia pustego stanu w pierwszej klatce
                setOpened(true);
                headingRef.current?.focus();
              }}
              className={SOFT_BUTTON}
            >
              Pokaż osoby
            </button>
          </div>
        )}
      </div>

      {/* Region stały (nie montowany razem z treścią) - czytnik ogłasza komunikat o wyłączonych wynikach osobowych po kliknięciu. */}
      <p aria-live="polite" className="sr-only">
        {personalDisabled ? 'Wyniki osobowe są wyłączone, więc nie pokazujemy listy osób.' : ''}
      </p>

      {!opened && personalDisabled && (
        <p className="px-5 pb-5 text-sm sm:px-6 print:hidden">
          Wyniki osobowe są wyłączone, więc nie pokazujemy listy osób.{' '}
          <Link href="/dashboard/settings?sekcja=prywatnosc" className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
            Włącz je w ustawieniach
          </Link>{' '}
          (wymaga uzasadnienia).
        </p>
      )}

      {opened && (
      <>
      <div className="flex flex-wrap gap-3 px-5 pt-4 print:hidden">
        <SearchInput
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Szukaj po imieniu, nazwisku lub e-mailu"
          aria-label="Szukaj pracownika"
          maxLength={100}
          className="min-w-64 flex-1"
        />
        <SelectField
          value={departmentId}
          onChange={(event) => {
            setDepartmentId(event.target.value);
            setPage(1);
          }}
          aria-label="Filtruj po dziale"
        >
          <option value="">Wszystkie działy</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </SelectField>
      </div>

      {loadError ? (
        // Błąd zamiast tabeli: wcześniej pod alertem wisiało „Ładowanie…” bez końca (puste items, B-190).
        <div role="alert" className="mx-5 my-4 flex flex-wrap items-center justify-between gap-3 rounded-btn bg-danger-soft p-3 text-sm font-semibold text-danger">
          <span>{loadError}</span>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            Spróbuj ponownie
          </Button>
        </div>
      ) : items.length === 0 && !isLoading ? (
        <EmptyState
          icon={Users}
          title={isFiltered ? 'Brak pasujących pracowników' : 'Nie ma jeszcze kogo raportować'}
          description={
            isFiltered
              ? 'Zmień wyszukiwaną frazę albo wybierz inny dział.'
              : 'Gdy zaprosisz pracowników i przypiszesz im szkolenia, zobaczysz tu ich status.'
          }
        />
      ) : (
        <Table aria-busy={isLoading}>
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <Th
                  key={column.label}
                  aria-sort={
                    column.field && column.field === sortBy
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  {column.field ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(column.field as UsersStatusSortField)}
                      className="font-bold uppercase tracking-[0.04em] hover:text-ink"
                    >
                      {column.label}
                      {column.field === sortBy ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  ) : (
                    column.label
                  )}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={COLUMNS.length} className="px-5 py-6 text-center text-muted">
                  Ładowanie…
                </td>
              </tr>
            ) : (
              items.map((row) => {
                const badge = STATUS_BADGES[row.complianceStatus];
                const fullName = [row.firstName, row.lastName].filter(Boolean).join(' ');
                return (
                  <Tr key={row.id}>
                    <Td>
                      <div className="flex items-center gap-2.5">
                        <InitialsAvatar initials={initialsFrom(row.firstName, row.lastName, row.email)} />
                        <div>
                          <div className="font-semibold">{fullName || row.email}</div>
                          {fullName && <div className="text-xs text-muted">{row.email}</div>}
                        </div>
                      </div>
                    </Td>
                    <Td>
                      {/* Dział zwykłym tekstem - fioletowa pigułka wyglądała jak status „W trakcie” (D-223). */}
                      {row.departmentName ? <span>{row.departmentName}</span> : <span className="text-muted">Brak działu</span>}
                    </Td>
                    <Td>
                      {row.completionPercentage === null ? (
                        <span className="text-muted">Brak przypisań</span>
                      ) : (
                        <div className="flex items-center gap-3">
                          <div className="w-28">
                            <ProgressBar
                              value={row.completionPercentage}
                              tone={toneForPercent(row.completionPercentage)}
                              label={`Postęp: ${fullName || row.email}`}
                            />
                          </div>
                          <b className="w-10">{row.completionPercentage}%</b>
                        </div>
                      )}
                    </Td>
                    <Td className="text-muted">{formatDateTime(row.lastActivityAt)}</Td>
                    <Td>
                      <Pill tone={badge.tone} dot>
                        {badge.label}
                      </Pill>
                    </Td>
                  </Tr>
                );
              })
            )}
          </tbody>
        </Table>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-[13px] text-muted print:hidden">
        <span>
          Razem: {total} · Strona {Math.min(page, lastPage)} z {lastPage}
        </span>
        <div className="flex gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1 || isLoading}
          >
            Poprzednia
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPage((current) => Math.min(lastPage, current + 1))}
            disabled={page >= lastPage || isLoading}
          >
            Następna
          </Button>
        </div>
      </div>
      </>
      )}
    </section>
  );
}
