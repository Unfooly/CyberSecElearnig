'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { UserStatus } from '@cyberszkolo/shared';
import {
  ASSIGNABLE_ROLES,
  ROLE_LABELS,
  type AssignableRole,
  type DepartmentOption,
  type InviteUserResult,
  type UserListItem,
  type UsersListResponse,
  type UsersSummary,
} from '@/lib/users-types';
import { Plus, Upload } from '@/components/icons';
import Button from '@/components/ui/Button';
import { SearchInput, SelectField } from '@/components/ui/Fields';
import { Pagination } from '@/components/ui/ListControls';
import PageHeader from '@/components/ui/PageHeader';
import { TableFooter, TableToolbar } from '@/components/ui/Table';
import { plural } from '@/lib/plural';
import TeamStats from './TeamStats';
import UsersTable from './UsersTable';
import InviteUserModal from './InviteUserModal';
import EditUserModal from './EditUserModal';
import ImportUsersModal from './ImportUsersModal';

const PAGE_SIZE = 20;

/** „Wyświetlono 21–40 z 57 osób” - zakres bieżącej strony listy (D-314). */
export function rangeSummary(page: number, pageSize: number, shown: number, total: number): string {
  const unit = plural(total, 'osoby', 'osób', 'osób');
  if (shown === 0) return `Wyświetlono 0 z ${total} ${unit}`;
  const from = (page - 1) * pageSize + 1;
  return `Wyświetlono ${from}–${from + shown - 1} z ${total} ${unit}`;
}
const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_ID = 'team-search';
// Zgodne z USER_SORTS w API (apps/api/src/users/dto/list-users-query.dto.ts) - inna wartość z adresu jest pomijana (lista bez sortowania).
const SORTS = ['name', '-name', 'email', '-email', 'department', '-department', 'role', '-role', 'status', '-status'] as const;

// Filtry roli i statusu (D-329) - wartości zgodne z API (`role`, `status` w ListUsersQueryDto); inna wartość z adresu = brak filtra.
const STATUS_OPTIONS: readonly { value: UserStatus; label: string }[] = [
  { value: UserStatus.ACTIVE, label: 'Status: Aktywny' },
  { value: UserStatus.INVITED, label: 'Status: Zaproszony' },
];
const oneOf = <T extends string>(value: string | null | undefined, allowed: readonly T[]): T | '' =>
  value && (allowed as readonly string[]).includes(value) ? (value as T) : '';

/** Stan listy z adresu (`?q=&dzial=&rola=&status=&sort=&strona=`) - odświeżenie strony i link zachowują filtry, sortowanie i stronę. */
// Wartości przycięte do limitów API (szukanie do 100 znaków, strona do 100 000) - ręcznie zmieniony adres nie kończy się błędem 400.
function readState(params: URLSearchParams | null) {
  const sort = params?.get('sort') ?? null;
  const page = Number(params?.get('strona'));
  return {
    q: (params?.get('q') ?? '').trim().slice(0, 100),
    departmentId: params?.get('dzial') ?? '',
    role: oneOf(params?.get('rola'), ASSIGNABLE_ROLES),
    status: oneOf(params?.get('status'), STATUS_OPTIONS.map((option) => option.value)),
    sort: sort && (SORTS as readonly string[]).includes(sort) ? sort : null,
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, 100_000) : 1,
  };
}

export default function UsersPageClient() {
  const pathname = usePathname() ?? '/dashboard/users';
  const params = useSearchParams();
  const [initial] = useState(() => readState(params));

  const [users, setUsers] = useState<UserListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(initial.page);
  // Strona, z której pochodzą wyświetlane wiersze. `page` zmienia się od razu po kliknięciu, a dane dopiero po odpowiedzi API - licznik
  // w stopce liczony z `page` pokazywałby (i ogłaszał) na chwilę zakres spoza listy, np. „41–60 z 45” (review D-314).
  const [loadedPage, setLoadedPage] = useState(initial.page);
  const [searchInput, setSearchInput] = useState(initial.q);
  const [search, setSearch] = useState(initial.q);
  const [departmentId, setDepartmentId] = useState(initial.departmentId);
  const [role, setRole] = useState<AssignableRole | ''>(initial.role);
  const [status, setStatus] = useState<UserStatus | ''>(initial.status);
  const [sort, setSort] = useState<string | null>(initial.sort);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  // Karty nad listą (D-329): null = jeszcze nie wczytano albo błąd - kreska zamiast liczby.
  const [summary, setSummary] = useState<UsersSummary | null>(null);
  const [departmentsLoaded, setDepartmentsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'warning'; text: string } | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  // Ponowne pobranie listy z BIEŻĄCYMI filtrami (licznik w zależnościach efektu) - handler zamknięty w starym renderze (np. DELETE
  // w toku, a w międzyczasie zmiana strony) nie pobierze nieaktualnej strony.
  const [reloadKey, setReloadKey] = useState(0);
  const lastWrittenQuery = useRef<string | null>(null);
  const reload = () => setReloadKey((value) => value + 1);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const [focusNotice, setFocusNotice] = useState(false);
  // Numer ostatniego żądania - odpowiedź wolniejszego, starszego żądania nie
  // może nadpisać stanu nowszego (szybka zmiana wyszukiwania/strony).
  const latestRequestId = useRef(0);

  const [showInvite, setShowInvite] = useState(false);
  const [showImportCsv, setShowImportCsv] = useState(false);
  const [editingUser, setEditingUser] = useState<UserListItem | null>(null);

  // Debounce: nie odpytujemy backendu na każde naciśnięcie klawisza, tylko
  // po chwili ciszy - i wracamy na stronę 1, bo wynik nowego wyszukiwania
  // może mieć mniej stron niż poprzedni.
  // Bez zmiany frazy (pierwszy render ze stroną z adresu) nic się nie dzieje - strona z linku zostaje.
  useEffect(() => {
    if (searchInput.trim() === search.trim()) return;
    const timeout = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reaguje tylko na pisanie, nie na zatwierdzoną frazę
  }, [searchInput]);

  // Stan w adresie bez wpisu w historii (replaceState - Next 14.2 synchronizuje z nim useSearchParams, D-291) i bez rundy do serwera.
  useEffect(() => {
    const next = new URLSearchParams();
    if (search.trim()) next.set('q', search.trim());
    if (departmentId) next.set('dzial', departmentId);
    if (role) next.set('rola', role);
    if (status) next.set('status', status);
    if (sort) next.set('sort', sort);
    if (page > 1) next.set('strona', String(page));
    const query = next.toString();
    const url = `${pathname}${query ? `?${query}` : ''}`;
    lastWrittenQuery.current = query;
    if (`${window.location.pathname}${window.location.search}` !== url) window.history.replaceState(window.history.state, '', url);
  }, [pathname, search, departmentId, role, status, sort, page]);

  // Adres zmieniony z zewnątrz (np. klik „Zespół” w menu na tej samej stronie, wstecz) - stan idzie za adresem. Zależność od tekstu
  // adresu, nie od obiektu: własny replaceState daje ten sam tekst co stan, więc nic się nie zmienia (bez pętli).
  const paramsText = params?.toString() ?? '';
  useEffect(() => {
    // Echo własnego zapisu (także pośredni adres przy dwóch szybkich zmianach) - nie cofa stanu.
    if (paramsText === lastWrittenQuery.current) return;
    const next = readState(new URLSearchParams(paramsText));
    if (next.q !== search.trim()) {
      setSearch(next.q);
      setSearchInput(next.q);
    }
    if (next.departmentId !== departmentId) setDepartmentId(next.departmentId);
    if (next.role !== role) setRole(next.role);
    if (next.status !== status) setStatus(next.status);
    if (next.sort !== sort) setSort(next.sort);
    if (next.page !== page) setPage(next.page);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tylko zmiana adresu
  }, [paramsText]);

  useEffect(() => {
    if (focusNotice) {
      noticeRef.current?.focus();
      setFocusNotice(false);
    }
  }, [focusNotice]);

  const fetchUsers = useCallback(async () => {
    const requestId = latestRequestId.current + 1;
    latestRequestId.current = requestId;
    let keepLoading = false;
    setIsLoading(true);
    setLoadError(null);
    try {
      const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (search.trim()) query.set('search', search.trim());
      if (departmentId) query.set('departmentId', departmentId);
      if (role) query.set('role', role);
      if (status) query.set('status', status);
      if (sort) query.set('sort', sort);
      const response = await fetch(`/api/users?${query.toString()}`);
      if (requestId !== latestRequestId.current) {
        return;
      }
      if (!response.ok) {
        // Guard API: organizacja czeka na weryfikację domeny => ekran weryfikacji.
        if (response.status === 403) {
          const body = await response.json().catch(() => null);
          if (body?.code === 'ORGANIZATION_PENDING_DOMAIN_VERIFICATION') {
            window.location.assign('/onboarding');
            return;
          }
        }
        setLoadError('Nie udało się załadować listy pracowników.');
        return;
      }
      const data = (await response.json()) as UsersListResponse;
      if (requestId !== latestRequestId.current) {
        return;
      }
      // Usunięcie ostatniego elementu ostatniej strony (albo strona ze starego linku) zostawiłoby pustą,
      // nieistniejącą stronę - wracamy na ostatnią, która ma dane.
      const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
      if (page > lastPage) {
        // Zostajemy w stanie wczytywania do odpowiedzi dla ostatniej strony (bez mignięcia pustego stanu pod paskiem).
        keepLoading = true;
        setPage(lastPage);
        return;
      }
      setUsers(data.items);
      setTotal(data.total);
      setSummary(data.summary ?? null);
      setLoadedPage(page);
    } catch {
      if (requestId === latestRequestId.current) {
        setLoadError('Nie udało się połączyć z serwerem.');
      }
    } finally {
      if (requestId === latestRequestId.current && !keepLoading) {
        setIsLoading(false);
      }
    }
  }, [page, search, departmentId, role, status, sort]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers, reloadKey]);

  // Błąd przy ponownym pobraniu zostawia ostatnią znaną listę (karta „Działy” bez skoku do kreski).
  const loadDepartments = useCallback(() => {
    fetch('/api/users/departments')
      .then((response) => {
        if (!response.ok) throw new Error('departments');
        return response.json();
      })
      .then((data) => {
        setDepartments(data as DepartmentOption[]);
        setDepartmentsLoaded(true);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  async function handleDelete(user: UserListItem) {
    // Jedna akcja na wiersz naraz (B-190): podwójne kliknięcie nie wyśle drugiego DELETE (404) ani drugiego zaproszenia (limit dzienny).
    if (busyUserId) return;
    setBusyUserId(user.id);
    setActionError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/users/${user.id}`, { method: 'DELETE' });
      if (response.ok) {
        // Wiersz znika od razu (nie dopiero po odświeżeniu listy) - przy wolnej sieci drugie „Usuń” nie wyśle drugiego DELETE.
        setUsers((current) => current.filter((item) => item.id !== user.id));
        setTotal((current) => Math.max(0, current - 1));
        setNotice({ kind: 'success', text: `Usunięto konto ${user.email}.` });
        // Wiersz z fokusem zniknął - fokus na komunikat (nie spada na stronę). Do odpowiedzi listy szkielet zamiast „zespół jest pusty”.
        setFocusNotice(true);
        setIsLoading(true);
        reload();
        return;
      }
      const data = await response.json().catch(() => null);
      setActionError(data?.message ?? 'Nie udało się usunąć pracownika.');
    } catch {
      setActionError('Nie udało się połączyć z serwerem.');
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleResendInvite(user: UserListItem) {
    if (busyUserId) return;
    setBusyUserId(user.id);
    setActionError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/users/${user.id}/resend-invite`, { method: 'POST' });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setActionError(data?.message ?? 'Nie udało się wysłać zaproszenia ponownie.');
        return;
      }
      setNotice(
        data?.inviteEmailSent
          ? { kind: 'success', text: `Wysłano zaproszenie ponownie na adres ${user.email}.` }
          : {
              kind: 'warning',
              text: `Nie udało się wysłać wiadomości na adres ${user.email}. Sprawdź, czy adres jest poprawny.`,
            },
      );
    } catch {
      setActionError('Nie udało się połączyć z serwerem.');
    } finally {
      setBusyUserId(null);
    }
  }

  function handleInvited(result: InviteUserResult) {
    setShowInvite(false);
    setNotice(
      result.inviteEmailSent
        ? { kind: 'success', text: `Zaproszenie wysłane na adres ${result.email}.` }
        : {
            kind: 'warning',
            text: `Konto ${result.email} zostało utworzone, ale wiadomość z zaproszeniem NIE została wysłana. Sprawdź poprawność adresu (użyj "Wyślij zaproszenie ponownie" albo usuń konto i zaproś ponownie).`,
          },
    );
    reload();
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const isFiltered = search.trim() !== '' || departmentId !== '' || role !== '' || status !== '';

  const inviteButton = (
    <Button onClick={() => setShowInvite(true)} icon={<Plus size={16} strokeWidth={2.4} aria-hidden="true" />}>
      Zaproś pracownika
    </Button>
  );

  function clearFilters() {
    setSearchInput('');
    setSearch('');
    setDepartmentId('');
    setRole('');
    setStatus('');
    setPage(1);
    // Przycisk znika razem z pustym stanem - fokus na pole szukania, nie na `body` (WCAG 2.4.3).
    document.getElementById(SEARCH_ID)?.focus();
  }

  // Pasek w ramce listy (D-329, makieta „new desig” Zespół): szukanie po lewej, filtry działu, roli i statusu po prawej.
  const toolbar = (
    <TableToolbar>
      <form role="search" className="w-full sm:w-72" onSubmit={(event) => event.preventDefault()}>
        <SearchInput
          id={SEARCH_ID}
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Szukaj pracownika lub e-mail…"
          aria-label="Szukaj pracowników po imieniu, nazwisku lub e-mailu"
          name="q"
          maxLength={100}
          autoComplete="off"
          spellCheck={false}
        />
      </form>
      <div className="grid w-full grid-cols-1 gap-2.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
        <SelectField
          aria-label="Filtruj po dziale"
          name="dzial"
          value={departmentId}
          onChange={(event) => {
            setDepartmentId(event.target.value);
            setPage(1);
          }}
          className="sm:w-auto"
        >
          <option value="">Wszystkie działy</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          aria-label="Filtruj po roli"
          name="rola"
          value={role}
          onChange={(event) => {
            setRole(event.target.value as AssignableRole | '');
            setPage(1);
          }}
          className="sm:w-auto"
        >
          <option value="">Wszystkie role</option>
          {ASSIGNABLE_ROLES.map((value) => (
            <option key={value} value={value}>
              {ROLE_LABELS[value]}
            </option>
          ))}
        </SelectField>
        <SelectField
          aria-label="Filtruj po statusie"
          name="status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as UserStatus | '');
            setPage(1);
          }}
          className="sm:w-auto"
        >
          <option value="">Status: Wszystkie</option>
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SelectField>
      </div>
    </TableToolbar>
  );

  return (
    <div>
      {/* Nagłówek wg makiety „new desig” Zespół (D-329): ścieżka, tytuł z podtytułem, po prawej import i jedyny przycisk główny. */}
      <PageHeader
        title="Zespół"
        breadcrumbs={[{ label: 'Organizacja' }, { label: 'Zespół' }]}
        subtitle="Zarządzanie pracownikami, działami, rolami i dostępem do platformy"
        actions={
          <>
            <Button variant="secondary" onClick={() => setShowImportCsv(true)} icon={<Upload size={16} strokeWidth={2.2} aria-hidden="true" />}>
              Importuj CSV
            </Button>
            {inviteButton}
          </>
        }
      />

      <TeamStats summary={summary} departments={departmentsLoaded ? departments : null} />

      {notice && (
        <p
          ref={noticeRef}
          tabIndex={-1}
          role={notice.kind === 'warning' ? 'alert' : 'status'}
          className={`mb-4 rounded-btn px-3 py-2 text-sm font-semibold outline-none ${
            notice.kind === 'warning' ? 'bg-warning-soft text-warning-ink' : 'bg-success-soft text-success-ink'
          }`}
        >
          {notice.text}
        </p>
      )}

      {actionError && (
        <p role="alert" className="mb-4 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink">
          {actionError}
        </p>
      )}

      {/* Błąd ładowania pod paskiem w ramce listy (D-329), a nie zamiast niej: pole szukania i filtry zostają (fokus, zmiana filtra), a pod
          paskiem nie stoi pusty stan „Twój zespół jest jeszcze pusty” (B-190). */}
      <UsersTable
        users={loadError ? [] : users}
        isLoading={isLoading}
        error={
          loadError && (
            <div role="alert" className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-btn bg-danger-soft px-4 py-3 text-sm font-semibold text-danger-ink sm:m-5">
              <span>{loadError}</span>
              <Button variant="secondary" size="sm" onClick={reload}>
                Spróbuj ponownie
              </Button>
            </div>
          )
        }
        onEdit={setEditingUser}
        onDelete={handleDelete}
        onResendInvite={handleResendInvite}
        busyUserId={busyUserId}
        isFiltered={isFiltered}
        emptyAction={inviteButton}
        toolbar={toolbar}
        clearFiltersAction={
          <Button variant="secondary" onClick={clearFilters}>
            Wyczyść filtry
          </Button>
        }
        sort={sort}
        onSort={(next) => {
          setSort(next);
          setPage(1);
        }}
        // Stopka w ramce listy (D-314, makieta „zespol”): licznik po lewej, stronicowanie po prawej (tylko gdy stron jest więcej).
        footer={
          <TableFooter
            summary={rangeSummary(loadedPage, PAGE_SIZE, users.length, total)}
            pagination={
              totalPages > 1 ? (
                <Pagination page={Math.min(page, totalPages)} pages={totalPages} onPage={setPage} label="Strony listy pracowników" />
              ) : undefined
            }
          />
        }
      />

      {showInvite && <InviteUserModal departments={departments} onClose={() => setShowInvite(false)} onCreated={handleInvited} />}

      {editingUser && (
        <EditUserModal
          user={editingUser}
          departments={departments}
          onClose={() => setEditingUser(null)}
          onSaved={() => {
            setEditingUser(null);
            reload();
          }}
        />
      )}

      {showImportCsv && (
        <ImportUsersModal
          onClose={() => setShowImportCsv(false)}
          // Import zakłada brakujące działy - odświeżamy też listę działów (karta „Działy” i filtr).
          onChanged={() => {
            reload();
            loadDepartments();
          }}
        />
      )}
    </div>
  );
}
