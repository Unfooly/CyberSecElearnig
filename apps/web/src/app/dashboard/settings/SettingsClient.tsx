'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import Card, { CardHeader } from '@/components/ui/Card';
import Switch from '@/components/ui/Switch';
import { DEFAULT_TIMEZONE } from '@/lib/datetime';
import type { OrganizationOverview } from '@/lib/organization';

const COUNTRY_NAMES: Record<string, string> = { PL: 'Polska' };
const TIMEZONE_CHOICES = ['Europe/Warsaw', 'Europe/Berlin', 'Europe/London', 'Europe/Kyiv', 'UTC'];

function StatusMessage({ message }: { message: { kind: 'error' | 'success'; text: string } }) {
  return (
    <p
      role={message.kind === 'error' ? 'alert' : 'status'}
      className={`mt-2 rounded-btn px-3 py-2 text-sm font-semibold ${message.kind === 'error' ? 'bg-danger-soft text-danger-ink' : 'bg-success-soft text-success-ink'}`}
    >
      {message.text}
    </p>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="w-44 shrink-0 text-sm text-muted">{label}</dt>
      <dd className="text-sm font-semibold">{value}</dd>
    </div>
  );
}

/** `children` - dodatkowe karty przełączników (przypomnienia, wyniki osobowe) dołączane przez stronę do prawej kolumny. */
export default function SettingsClient({ organization, children }: { organization: OrganizationOverview; children?: ReactNode }) {
  const [selfJoin, setSelfJoin] = useState(organization.selfJoinEnabled);
  // Ranking organizacji (D-112): domyślnie włączony; starsze odpowiedzi API bez pola = włączony.
  const [leaderboard, setLeaderboard] = useState(organization.leaderboardEnabled !== false);
  const [leaderboardMessage, setLeaderboardMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [timezone, setTimezone] = useState(organization.timezone ?? DEFAULT_TIMEZONE);
  const router = useRouter();
  const [isLoggingOutAll, setIsLoggingOutAll] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  // Osobny komunikat strefy czasowej, wyświetlany przy niej (B-190: wcześniej pokazywał się w karcie „Dołączanie pracowników”).
  const [timezoneMessage, setTimezoneMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  // „Wyloguj wszędzie” kończy też bieżącą sesję - drugi krok potwierdzenia (B-190).
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);

  const domainVerified = organization.domain?.verified === true;
  const { billing, domain } = organization;

  async function handleLogoutAll() {
    setIsLoggingOutAll(true);
    setSessionsError(null);
    try {
      const response = await fetch('/api/auth/logout-all', { method: 'POST' });
      if (!response.ok) {
        setSessionsError('Nie udało się wylogować ze wszystkich urządzeń. Spróbuj ponownie.');
        return;
      }
      router.push('/login');
      router.refresh();
    } catch {
      setSessionsError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setIsLoggingOutAll(false);
    }
  }

  async function handleToggle(next: boolean) {
    setIsSaving(true);
    setMessage(null);
    try {
      const response = await fetch('/api/organization/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selfJoinEnabled: next }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setMessage({ kind: 'error', text: data?.message ?? 'Nie udało się zapisać ustawienia.' });
        return;
      }
      // Wartość z API; przy nieoczekiwanym ciele zostaje to, o co użytkownik poprosił (API odpowiedziało sukcesem).
      setSelfJoin(typeof data?.selfJoinEnabled === 'boolean' ? data.selfJoinEnabled : next);
      setMessage({ kind: 'success', text: 'Ustawienie zapisane.' });
    } catch {
      setMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleLeaderboard(next: boolean) {
    setIsSaving(true);
    setLeaderboardMessage(null);
    try {
      const response = await fetch('/api/organization/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leaderboardEnabled: next }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setLeaderboardMessage({ kind: 'error', text: data?.message ?? 'Nie udało się zapisać ustawienia.' });
        return;
      }
      setLeaderboard(typeof data?.leaderboardEnabled === 'boolean' ? data.leaderboardEnabled : next);
      setLeaderboardMessage({ kind: 'success', text: next ? 'Ranking włączony.' : 'Ranking wyłączony.' });
    } catch {
      setLeaderboardMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleTimezone(next: string) {
    setIsSaving(true);
    setTimezoneMessage(null);
    try {
      const response = await fetch('/api/organization/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timezone: next }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setTimezoneMessage({ kind: 'error', text: Array.isArray(data?.message) ? data.message.join(' ') : (data?.message ?? 'Nie udało się zapisać strefy czasowej.') });
        return;
      }
      setTimezone(typeof data?.timezone === 'string' ? data.timezone : next);
      setTimezoneMessage({ kind: 'success', text: 'Strefa czasowa zapisana.' });
    } catch {
      setTimezoneMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' });
    } finally {
      setIsSaving(false);
    }
  }

  const sessionsCard = (
    <SessionsCard
      confirmLogoutAll={confirmLogoutAll}
      setConfirmLogoutAll={setConfirmLogoutAll}
      isLoggingOutAll={isLoggingOutAll}
      sessionsError={sessionsError}
      handleLogoutAll={() => void handleLogoutAll()}
    />
  );

  // Najczęstsze strefy; aktualna wartość z API jest zawsze na liście (także spoza niej).
  const timezoneOptions = TIMEZONE_CHOICES.includes(timezone) ? TIMEZONE_CHOICES : [timezone, ...TIMEZONE_CHOICES];

  // Dwie kolumny od lg (makieta 09, D-263): z lewej dane organizacji, z prawej przełączniki (tu i w kartach podanych przez stronę -
  // przypomnienia, wyniki osobowe). Na telefonie jedna kolumna w tej samej kolejności.
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="space-y-6">
      <Card>
        <CardHeader title="Dane firmy" />
        <div className="p-5">
          {billing ? (
            <dl className="space-y-3">
              <Row label="Nazwa wyświetlana" value={organization.name} />
              <Row label="Pełna nazwa firmy" value={billing.legalName} />
              <Row label="NIP" value={billing.taxId} />
              <Row label="Adres" value={`${billing.addressLine}, ${billing.postalCode} ${billing.city}`} />
              <Row label="Kraj" value={COUNTRY_NAMES[billing.country] ?? billing.country} />
            </dl>
          ) : (
            <p className="text-sm text-muted">Brak danych firmy (organizacja utworzona przed rejestracją samoobsługową).</p>
          )}
          <p className="mt-4 text-xs text-muted">Zmiana danych firmy: skontaktuj się z nami.</p>
        </div>
      </Card>

      <Card>
        <CardHeader title="Domena" />
        <div className="p-5 text-sm">
          {domain ? (
            <p>
              <strong>{domain.name}</strong> -{' '}
              {domain.verified ? (
                <span className="font-semibold text-success">zweryfikowana</span>
              ) : (
                <>
                  <span className="font-semibold text-warning">czeka na weryfikację</span>.{' '}
                  <Link href="/onboarding" className="font-semibold text-accent-ink underline">
                    Zweryfikuj domenę
                  </Link>
                </>
              )}
            </p>
          ) : (
            <p className="text-muted">Brak domeny do weryfikacji.</p>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Strefa czasowa" />
        <div className="space-y-2 p-5 text-sm">
          <label className="block font-semibold">
            Strefa czasowa organizacji
            <select
              value={timezone}
              disabled={isSaving}
              onChange={(event) => handleTimezone(event.target.value)}
              className="mt-1 block h-11 w-full max-w-sm rounded-btn border border-border-strong bg-surface px-3 font-medium"
            >
              {timezoneOptions.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>
          {/* Tekst dla klienta zamiast notatki programisty (B-190); stan faktyczny bez zmian - ekrany używają jeszcze stałej strefy. */}
          <p className="text-xs text-muted">
            Na razie daty i godziny w aplikacji są pokazywane w strefie {DEFAULT_TIMEZONE}. Wybrana strefa zacznie obowiązywać na wszystkich
            ekranach wkrótce.
          </p>
          {timezoneMessage && <StatusMessage message={timezoneMessage} />}
        </div>
      </Card>

      {sessionsCard}
      </div>

      <div className="space-y-6">
      <Card>
        <CardHeader title="Dołączanie pracowników" />
        <div className="p-5">
          {/* Wiersz przełącznika jak w makiecie 09: opis z lewej, przełącznik z prawej; cały wiersz jest etykietą. */}
          <label className="flex items-start justify-between gap-4 text-sm">
            <span>
              <span className="font-semibold">Pozwól pracownikom dołączać samodzielnie</span>
              {/* Nic jeszcze nie czyta `selfJoinEnabled` (CLAUDE.md, „Planowane”) - opis nie obiecuje działania, którego nie ma (B-190). */}
              <span className="mt-0.5 block text-muted">
                Osoby z adresem w domenie {domain?.name ?? 'firmowej'} będą mogły same dołączyć do organizacji. Funkcja zacznie działać wkrótce -
                Twój wybór zapamiętamy.
              </span>
            </span>
            <Switch checked={selfJoin} disabled={!domainVerified || isSaving} onChange={(event) => handleToggle(event.target.checked)} className="mt-0.5" />
          </label>
          {!domainVerified && (
            <p className="mt-3 text-xs text-muted">Ta opcja będzie dostępna po zweryfikowaniu domeny.</p>
          )}
          {message && (
            <p
              role={message.kind === 'error' ? 'alert' : 'status'}
              className={`mt-4 rounded-btn px-3 py-2 text-sm font-semibold ${
                message.kind === 'error' ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'
              }`}
            >
              {message.text}
            </p>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Ranking pracowników" />
        <div className="p-5">
          <label className="flex items-start justify-between gap-4 text-sm">
            <span>
              <span className="font-semibold">Pokazuj ranking organizacji</span>
              <span className="mt-0.5 block text-muted">
                Pracownicy widzą pierwszą dziesiątkę i swoją pozycję (imię, inicjał nazwiska, poziom, XP i przypięte osiągnięcia) -
                tylko w obrębie Twojej organizacji.
              </span>
            </span>
            <Switch checked={leaderboard} disabled={isSaving} onChange={(event) => handleLeaderboard(event.target.checked)} className="mt-0.5" />
          </label>
          {leaderboardMessage && (
            <p
              role={leaderboardMessage.kind === 'error' ? 'alert' : 'status'}
              className={`mt-4 rounded-btn px-3 py-2 text-sm font-semibold ${
                leaderboardMessage.kind === 'error' ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'
              }`}
            >
              {leaderboardMessage.text}
            </p>
          )}
        </div>
      </Card>

      {children}
      </div>
    </div>
  );
}

function SessionsCard({
  confirmLogoutAll,
  setConfirmLogoutAll,
  isLoggingOutAll,
  sessionsError,
  handleLogoutAll,
}: {
  confirmLogoutAll: boolean;
  setConfirmLogoutAll: (value: boolean) => void;
  isLoggingOutAll: boolean;
  sessionsError: string | null;
  handleLogoutAll: () => void;
}) {
  return (
      <Card>
        <CardHeader title="Sesje" />
        <div className="p-5 text-sm">
          <p className="mb-3 text-muted">
            Wyloguje Cię ze wszystkich urządzeń i przeglądarek, także tej. Użyj tego, gdy zgubisz urządzenie albo
            podejrzewasz, że ktoś ma dostęp do Twojego konta.
          </p>
          {confirmLogoutAll ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold">Na pewno? Wylogujesz też tę przeglądarkę.</span>
              <Button variant="danger" onClick={handleLogoutAll} disabled={isLoggingOutAll}>
                {isLoggingOutAll ? 'Wylogowywanie…' : 'Tak, wyloguj wszędzie'}
              </Button>
              {/* autoFocus: przycisk „Wyloguj wszędzie” z fokusem zniknął - fokus na bezpieczną opcję, nie na <body>. */}
              <Button variant="secondary" autoFocus onClick={() => setConfirmLogoutAll(false)} disabled={isLoggingOutAll}>
                Anuluj
              </Button>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => setConfirmLogoutAll(true)}>
              Wyloguj wszędzie
            </Button>
          )}
          {sessionsError && (
            <p role="alert" className="mt-3 rounded-btn bg-danger-soft px-3 py-2 font-semibold text-danger">
              {sessionsError}
            </p>
          )}
        </div>
      </Card>
  );
}
