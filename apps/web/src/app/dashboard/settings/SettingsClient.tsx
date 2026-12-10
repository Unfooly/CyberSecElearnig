'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import { DEFAULT_TIMEZONE } from '@/lib/datetime';
import type { OrganizationOverview } from '@/lib/organization';
import type { PersonalResultsSettings, VisibilityAuditEntry } from '@/lib/phishing-types';
import type { SettingsHistoryPage } from '@/lib/settings-history';
import OutlookAddinSettings from './OutlookAddinSettings';
import PhishingResultsSettings from './PhishingResultsSettings';
import SettingsHistory from './SettingsHistory';
import { SECTIONS, parseSection, sectionHref, sectionLabel, type SectionId } from './sections';
import { ConfirmDialog, FIELD_CLASS, FieldError, LiveRegion, SettingsFooter, Subsection, SwitchRow, type LiveMessage } from './settings-ui';

const COUNTRY_NAMES: Record<string, string> = { PL: 'Polska' };
const TIMEZONE_CHOICES = ['Europe/Warsaw', 'Europe/Berlin', 'Europe/London', 'Europe/Kyiv', 'UTC'];

/** Wartości zapisywane przyciskiem „Zapisz” (sekcje ze stopką). `reminders` = null - ustawienie niedostępne (błąd API albo PENDING). */
interface Values {
  timezone: string;
  selfJoin: boolean;
  leaderboard: boolean;
  ai: boolean;
  reminders: boolean | null;
}
type Field = keyof Values;

const SECTION_FIELDS: Partial<Record<SectionId, Field[]>> = {
  organizacja: ['timezone'],
  pracownicy: ['selfJoin', 'leaderboard', 'ai'],
  powiadomienia: ['reminders'],
};
/** Pola zapisywane jednym PATCH /organization/settings (API przyjmuje kilka naraz). Przypomnienia mają osobny PUT. */
const ORG_API_FIELD: Partial<Record<Field, string>> = {
  timezone: 'timezone',
  selfJoin: 'selfJoinEnabled',
  leaderboard: 'leaderboardEnabled',
  ai: 'mailAnalysisAiEnabled',
};
/** Id kontrolek - fokus na pierwszy błąd po „Zapisz”. */
const FIELD_INPUT_ID: Record<Field, string> = {
  timezone: 'ustawienia-strefa',
  selfJoin: 'ustawienia-samodzielne-dolaczanie',
  leaderboard: 'ustawienia-ranking',
  ai: 'ustawienia-ocena-ai',
  reminders: 'ustawienia-przypomnienia',
};

const NETWORK_ERROR = 'Nie udało się połączyć z serwerem. Sprawdź połączenie i kliknij „Zapisz” ponownie.';

function apiError(data: unknown, fallback: string): string {
  const message = (data as { message?: unknown } | null)?.message;
  if (Array.isArray(message)) return message.join(' ');
  return typeof message === 'string' && message ? message : fallback;
}

// fromPopState: adres już wskazuje cel (wstecz/dalej) - po „Odrzuć” bez nowego wpisu w historii, po „Zostań” adres wraca na bieżącą sekcję.
type PendingNavigation = { kind: 'section'; id: SectionId; fromPopState?: boolean } | { kind: 'href'; href: string } | null;

export interface SettingsClientProps {
  organization: OrganizationOverview;
  initialSection: SectionId;
  /** Przypomnienia o terminach (D-233); null - nie udało się wczytać albo organizacja PENDING. */
  remindersEnabled: boolean | null;
  personalResults: { settings: PersonalResultsSettings; audit: VisibilityAuditEntry[] } | null;
  history: SettingsHistoryPage | null;
}

/**
 * Ustawienia organizacji v3 (makiety ustawienia-v3-*, D-291): kolumna nawigacji z sekcjami w adresie (`?sekcja=`), panel treści z
 * podsekcjami. Zmiany przełączników i strefy czasowej zostają lokalne do „Zapisz” (sekcja ze stopką); „Wyloguj wszędzie”, włączenie wyników
 * osobowych i odłączenie dodatku to akcje natychmiastowe z oknem potwierdzenia. Wyjście z sekcji albo ze strony z niezapisanymi zmianami
 * pyta o potwierdzenie (nawigacja w sekcjach, wstecz/dalej, linki strony, zamknięcie karty).
 */
export default function SettingsClient({ organization, initialSection, remindersEnabled, personalResults, history }: SettingsClientProps) {
  const router = useRouter();
  const isPending = organization.status === 'PENDING_DOMAIN_VERIFICATION';
  const domainVerified = organization.domain?.verified === true;
  const timezoneForDates = organization.timezone ?? DEFAULT_TIMEZONE;

  const initialValues: Values = {
    timezone: organization.timezone ?? DEFAULT_TIMEZONE,
    selfJoin: organization.selfJoinEnabled,
    // Ranking organizacji (D-112): domyślnie włączony; starsze odpowiedzi API bez pola = włączony.
    leaderboard: organization.leaderboardEnabled !== false,
    ai: organization.mailAnalysisAiEnabled === true,
    reminders: remindersEnabled,
  };
  const [saved, setSaved] = useState<Values>(initialValues);
  const [draft, setDraft] = useState<Values>(initialValues);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [message, setMessage] = useState<LiveMessage>(null);
  const [focusField, setFocusField] = useState<Field | null>(null);

  const [section, setSection] = useState<SectionId>(initialSection);
  const [pending, setPending] = useState<PendingNavigation>(null);
  const [privacyDirty, setPrivacyDirty] = useState(false);
  const [privacyReset, setPrivacyReset] = useState(0);
  const headingRefs = useRef<Partial<Record<SectionId, HTMLHeadingElement | null>>>({});

  const sectionDirty = useCallback(
    (id: SectionId) => (id === 'prywatnosc' ? privacyDirty : (SECTION_FIELDS[id] ?? []).some((field) => draft[field] !== saved[field])),
    [draft, saved, privacyDirty],
  );
  const dirty = sectionDirty(section);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const sectionRef = useRef(section);
  sectionRef.current = section;

  // Telefon: poziomy pasek sekcji przewinięty do aktywnej (np. wejście z ?sekcja=konto). block: 'nearest' - strona się nie przesuwa.
  useEffect(() => {
    const active = document.querySelector<HTMLElement>('[data-settings-nav] [aria-current="page"]');
    active?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [section]);

  // Fokus na pierwsze pole z błędem po „Zapisz” (po wyrenderowaniu komunikatów).
  useEffect(() => {
    if (!focusField) return;
    document.getElementById(FIELD_INPUT_ID[focusField])?.focus();
    setFocusField(null);
  }, [focusField]);

  const showSection = useCallback((id: SectionId, push: boolean) => {
    setSection(id);
    setMessage(null);
    setErrors({});
    if (push) window.history.pushState(null, '', `${window.location.pathname}${sectionHref(id)}`);
    // Fokus na nagłówek nowej sekcji - czytnik ekranu ogłasza, gdzie jesteśmy (tylko po akcji użytkownika, nie przy wejściu na stronę).
    requestAnimationFrame(() => headingRefs.current[id]?.focus({ preventScroll: true }));
  }, []);

  function discardSection(id: SectionId) {
    if (id === 'prywatnosc') {
      setPrivacyReset((value) => value + 1);
      setPrivacyDirty(false);
      return;
    }
    const fields = SECTION_FIELDS[id] ?? [];
    setDraft((current) => ({ ...current, ...Object.fromEntries(fields.map((field) => [field, saved[field]])) }));
    setErrors({});
    setMessage(null);
  }

  // Sekcja z adresu (Next 14.2 aktualizuje useSearchParams także po natywnym pushState). Łapie nawigację Next na tę samą trasę, np. link
  // „Ustawienia” w menu przy otwartej sekcji „Pracownicy” - initialSection z serwera bywa wtedy ten sam co przy wejściu. Przy niezapisanych
  // zmianach albo w trakcie zapisu rozstrzyga okno / strażnik popstate i kliknięć.
  const urlSection = parseSection(useSearchParams()?.get('sekcja'));
  useEffect(() => {
    if (urlSection === sectionRef.current || dirtyRef.current || savingRef.current) return;
    showSection(urlSection, false);
  }, [urlSection, showSection]);

  // Wstecz/dalej: sekcja z adresu. Z niezapisanymi zmianami (albo w trakcie zapisu) widok zostaje, pojawia się pytanie.
  useEffect(() => {
    function onPopState() {
      const target = parseSection(new URLSearchParams(window.location.search).get('sekcja'));
      if (target === sectionRef.current) return;
      if (savingRef.current) {
        window.history.pushState(null, '', `${window.location.pathname}${sectionHref(sectionRef.current)}`);
        return;
      }
      if (dirtyRef.current) {
        setPending({ kind: 'section', id: target, fromPopState: true });
        return;
      }
      showSection(target, false);
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [showSection]);

  // Linki poza nawigacją ustawień (menu panelu, logo...) - przechwycone w fazie capture, zanim obsłuży je router Next.
  useEffect(() => {
    function onClick(event: globalThis.MouseEvent) {
      if (!(dirtyRef.current || savingRef.current) || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.closest('[data-settings-nav]') || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return; // inna domena - pyta przeglądarka (beforeunload)
      event.preventDefault();
      event.stopPropagation();
      // W trakcie zapisu (krótko) nawigacja czeka - wynik zapisu trafia do sekcji, której dotyczy.
      if (savingRef.current) return;
      setPending({ kind: 'href', href: `${url.pathname}${url.search}${url.hash}` });
    }
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    }
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  function onNavClick(event: MouseEvent<HTMLAnchorElement>, id: SectionId) {
    // Środkowy przycisk, Ctrl/Cmd/Shift+klik - nowa karta/okno jak przy zwykłym linku.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (id === section || savingRef.current) return;
    if (dirty) {
      setPending({ kind: 'section', id });
      return;
    }
    showSection(id, true);
  }

  function confirmLeave() {
    const target = pending;
    discardSection(section);
    dirtyRef.current = false;
    setPending(null);
    if (target?.kind === 'section') showSection(target.id, !target.fromPopState);
    else if (target?.kind === 'href') router.push(target.href);
  }

  function stay() {
    // Wstecz/dalej: adres pokazuje już cel - wraca na bieżącą sekcję (widok się nie zmienił).
    if (pending?.kind === 'section' && pending.fromPopState) {
      window.history.pushState(null, '', `${window.location.pathname}${sectionHref(section)}`);
    }
    setPending(null);
  }

  function setField<F extends Field>(field: F, value: Values[F]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setMessage(null);
  }

  async function save() {
    if (savingRef.current) return;
    const fields = (SECTION_FIELDS[section] ?? []).filter((field) => draft[field] !== saved[field]);
    if (fields.length === 0) {
      setMessage({ kind: 'info', text: 'Brak zmian do zapisania' });
      return;
    }
    const sent = draft;
    savingRef.current = true;
    setSaving(true);
    setMessage(null);
    setErrors({});
    const nextErrors: Partial<Record<Field, string>> = {};
    const confirmed: Partial<Values> = {};

    const orgFields = fields.filter((field) => ORG_API_FIELD[field]);
    if (orgFields.length > 0) {
      try {
        const response = await fetch('/api/organization/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.fromEntries(orgFields.map((field) => [ORG_API_FIELD[field], draft[field]]))),
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          const text = apiError(data, 'Nie udało się zapisać. Spróbuj ponownie za chwilę.');
          for (const field of orgFields) nextErrors[field] = text;
        } else {
          for (const field of orgFields) {
            // Wartość z API; przy nieoczekiwanym ciele zostaje to, o co poproszono (API odpowiedziało sukcesem).
            const fromApi = (data as Record<string, unknown> | null)?.[ORG_API_FIELD[field] as string];
            (confirmed as Record<string, unknown>)[field] = typeof fromApi === typeof draft[field] ? fromApi : draft[field];
          }
        }
      } catch {
        for (const field of orgFields) nextErrors[field] = NETWORK_ERROR;
      }
    }

    if (fields.includes('reminders')) {
      try {
        const response = await fetch('/api/course-assignments/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ remindersEnabled: draft.reminders }),
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || typeof data?.remindersEnabled !== 'boolean') {
          nextErrors.reminders = apiError(data, 'Nie udało się zapisać przypomnień. Spróbuj ponownie za chwilę.');
        } else {
          confirmed.reminders = data.remindersEnabled;
        }
      } catch {
        nextErrors.reminders = NETWORK_ERROR;
      }
    }

    setSaved((current) => ({ ...current, ...confirmed }));
    // Pole zmienione ponownie w trakcie żądania zostaje z nową wartością (nadal niezapisaną) - nie nadpisujemy go potwierdzoną starą.
    setDraft((current) => {
      const next = { ...current };
      for (const [field, value] of Object.entries(confirmed) as [Field, Values[Field]][]) {
        if (current[field] === sent[field]) (next as Record<Field, Values[Field]>)[field] = value;
      }
      return next;
    });
    setErrors(nextErrors);
    const failed = fields.filter((field) => nextErrors[field]);
    if (failed.length > 0) {
      setMessage({ kind: 'error', text: 'Nie wszystko zapisano. Popraw zaznaczone ustawienia i kliknij „Zapisz” ponownie.' });
      setFocusField(failed[0]);
    } else {
      setMessage({ kind: 'success', text: 'Zapisano' });
    }
    if (Object.keys(confirmed).length > 0) router.refresh(); // nowy wpis w „Historii zmian” (D-246)
    savingRef.current = false;
    setSaving(false);
  }

  // Najczęstsze strefy; aktualna wartość jest zawsze na liście (także spoza niej).
  const timezoneOptions = TIMEZONE_CHOICES.includes(draft.timezone) ? TIMEZONE_CHOICES : [draft.timezone, ...TIMEZONE_CHOICES];
  const { billing, domain } = organization;

  const footer = (
    <SettingsFooter dirty={dirty} saving={saving} message={message} onSave={() => void save()} onCancel={() => discardSection(section)} />
  );

  const panels: Record<SectionId, ReactNode> = {
    organizacja: (
      <>
        <Subsection title="Dane firmy" description="Dane podane przy rejestracji firmy, tylko do odczytu.">
          {billing ? (
            <div className="grid gap-x-[22px] gap-y-4 sm:grid-cols-2">
              <ReadOnlyField id="ustawienia-nazwa" name="nazwaWyswietlana" label="Nazwa wyświetlana" value={organization.name} />
              <ReadOnlyField id="ustawienia-pelna-nazwa" name="pelnaNazwa" label="Pełna nazwa firmy" value={billing.legalName} />
              <ReadOnlyField id="ustawienia-nip" name="nip" label="NIP" value={billing.taxId} numeric />
              <ReadOnlyField id="ustawienia-kraj" name="kraj" label="Kraj" value={COUNTRY_NAMES[billing.country] ?? billing.country} />
              <div className="sm:col-span-2">
                <ReadOnlyField
                  id="ustawienia-adres"
                  name="adres"
                  label="Adres"
                  value={`${billing.addressLine}, ${billing.postalCode} ${billing.city}`}
                />
              </div>
            </div>
          ) : (
            <div className="grid gap-x-[22px] gap-y-4 sm:grid-cols-2">
              <ReadOnlyField id="ustawienia-nazwa" name="nazwaWyswietlana" label="Nazwa wyświetlana" value={organization.name} />
              <p className="text-sm text-muted sm:col-span-2">Brak danych firmy (organizacja utworzona przed rejestracją samoobsługową).</p>
            </div>
          )}
          <p className="mt-2 text-[12.5px] text-muted">Zmiana danych firmy: skontaktuj się z nami.</p>
        </Subsection>

        <Subsection title="Domena i czas" description="Domena firmy i strefa czasowa organizacji.">
          <div className="grid gap-x-[22px] gap-y-4 sm:grid-cols-2">
            <div className="min-w-0">
              {domain ? (
                <>
                  <label htmlFor="ustawienia-domena" className="mb-1.5 block text-[13px] font-semibold">
                    Domena
                  </label>
                  <div className="relative">
                    <input
                      id="ustawienia-domena"
                      name="domena"
                      type="text"
                      autoComplete="off"
                      readOnly
                      translate="no"
                      value={domain.name}
                      title={domain.name}
                      aria-describedby="ustawienia-domena-stan"
                      className={`${FIELD_CLASS} truncate pr-44`}
                    />
                    <span
                      id="ustawienia-domena-stan"
                      className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[13px] font-bold ${domain.verified ? 'text-success' : 'text-warning'}`}
                    >
                      {domain.verified ? 'zweryfikowana' : 'czeka na weryfikację'}
                    </span>
                  </div>
                  {!domain.verified && (
                    <Link href="/onboarding" className={`mt-1.5 inline-block rounded text-[13px] font-semibold text-accent underline underline-offset-[3px] ${FOCUS_RING}`}>
                      Zweryfikuj domenę
                    </Link>
                  )}
                </>
              ) : (
                <>
                  <p className="mb-1.5 text-[13px] font-semibold">Domena</p>
                  <p className="text-sm text-muted">Brak domeny do weryfikacji.</p>
                </>
              )}
            </div>
            <div className="min-w-0">
              <label htmlFor={FIELD_INPUT_ID.timezone} className="mb-1.5 block text-[13px] font-semibold">
                Strefa czasowa
              </label>
              <select
                id={FIELD_INPUT_ID.timezone}
                name="strefaCzasowa"
                autoComplete="off"
                value={draft.timezone}
                onChange={(event) => setField('timezone', event.target.value)}
                aria-invalid={errors.timezone ? true : undefined}
                aria-describedby={errors.timezone ? 'ustawienia-strefa-opis ustawienia-strefa-blad' : 'ustawienia-strefa-opis'}
                className={FIELD_CLASS}
              >
                {timezoneOptions.map((zone) => (
                  <option key={zone} value={zone} className="bg-field text-ink">
                    {zone}
                  </option>
                ))}
              </select>
              {/* Tekst dla klienta (B-190); stan faktyczny bez zmian - ekrany używają jeszcze stałej strefy. */}
              <p id="ustawienia-strefa-opis" className="mt-1.5 text-[12.5px] text-muted">
                Na razie daty i godziny w aplikacji są pokazywane w strefie {DEFAULT_TIMEZONE}. Wybrana strefa zacznie obowiązywać na wszystkich
                ekranach wkrótce.
              </p>
              <FieldError id="ustawienia-strefa-blad" message={errors.timezone} />
            </div>
          </div>
        </Subsection>

        {history ? (
          // key = najnowszy wpis: po zapisie (router.refresh) nowa pierwsza strona zastępuje stan listy (także dociągnięte starsze).
          <SettingsHistory key={history.items[0]?.id ?? 'pusto'} initial={history} timezone={timezoneForDates} />
        ) : (
          !isPending && (
            <Subsection title="Historia zmian" description="Kto i kiedy zmienił ustawienia organizacji.">
              <p className="text-sm text-muted">Nie udało się wczytać historii zmian. Odśwież stronę za chwilę.</p>
            </Subsection>
          )
        )}
      </>
    ),
    pracownicy: (
      <>
        <Subsection title="Dołączanie" description="Kto może wejść do organizacji bez zaproszenia.">
          <SwitchRow
            id={FIELD_INPUT_ID.selfJoin}
            name="samodzielneDolaczanie"
            label="Pozwól pracownikom dołączać samodzielnie"
            checked={draft.selfJoin}
            disabled={!domainVerified}
            onChange={(next) => setField('selfJoin', next)}
            error={errors.selfJoin}
            description={
              // Nic jeszcze nie czyta `selfJoinEnabled` (CLAUDE.md, „Planowane”) - opis nie obiecuje działania, którego nie ma (B-190).
              <>
                Osoby z adresem w domenie <span translate="no">{domain?.name ?? 'firmowej'}</span> będą mogły same dołączyć do organizacji. Funkcja
                zacznie działać wkrótce - Twój wybór zapamiętamy.
              </>
            }
          />
          {!domainVerified && <p className="text-[13px] text-muted">Ta opcja będzie dostępna po zweryfikowaniu domeny.</p>}
        </Subsection>
        <Subsection title="Ranking" description="Co pracownicy widzą o sobie nawzajem.">
          <SwitchRow
            id={FIELD_INPUT_ID.leaderboard}
            name="ranking"
            label="Pokazuj ranking organizacji"
            checked={draft.leaderboard}
            onChange={(next) => setField('leaderboard', next)}
            error={errors.leaderboard}
            description="Pracownicy widzą pierwszą dziesiątkę i swoją pozycję (imię, inicjał nazwiska, poziom, XP i przypięte osiągnięcia) - tylko w obrębie Twojej organizacji."
          />
        </Subsection>
        {/* Dodatek Outlook (D-285): po weryfikacji domeny (API nie wydaje tokenów organizacji PENDING). */}
        {isPending ? (
          <Subsection title="Przycisk „Zgłoś phishing” w Outlooku" description="Zgłaszanie i sprawdzanie podejrzanych wiadomości prosto z Outlooka.">
            <p className="text-sm text-muted">Dodatek będzie dostępny po zweryfikowaniu domeny.</p>
          </Subsection>
        ) : (
          <OutlookAddinSettings aiEnabled={draft.ai} onAiChange={(next) => setField('ai', next)} aiError={errors.ai} />
        )}
      </>
    ),
    powiadomienia: (
      <>
        <Subsection title="Przypomnienia" description="E-maile do pracowników o zbliżających się terminach szkoleń.">
          {draft.reminders === null ? (
            <p className="text-sm text-muted">
              {isPending ? 'Przypomnienia będą dostępne po zweryfikowaniu domeny.' : 'Nie udało się wczytać ustawienia przypomnień. Odśwież stronę za chwilę.'}
            </p>
          ) : (
            <SwitchRow
              id={FIELD_INPUT_ID.reminders}
              name="przypomnienia"
              label="Wysyłaj przypomnienia e-mailem"
              checked={draft.reminders}
              onChange={(next) => setField('reminders', next)}
              error={errors.reminders}
              description="Pracownik, który nie ukończył kursu z terminem, dostaje e-mail do tygodnia przed terminem, dzień przed i dzień po terminie (w godzinach 8-18). E-mail zawiera imię, nazwę kursu, termin i link do szkoleń."
            />
          )}
        </Subsection>
      </>
    ),
    prywatnosc: personalResults ? (
      <PhishingResultsSettings
        initial={personalResults.settings}
        initialAudit={personalResults.audit}
        timezone={timezoneForDates}
        onDirtyChange={setPrivacyDirty}
        resetSignal={privacyReset}
      />
    ) : (
      <Subsection title="Wyniki osobowe symulacji" description="Czy administrator widzi, kto kliknął w symulację phishingu.">
        <p className="text-sm text-muted">
          {isPending ? 'Ustawienie będzie dostępne po zweryfikowaniu domeny.' : 'Nie udało się wczytać ustawienia. Odśwież stronę za chwilę.'}
        </p>
      </Subsection>
    ),
    konto: <AccountSection />,
  };

  return (
    // data-settings-v3: zaczepienie stylów strony (scroll-padding pod przyklejoną stopką, touch-action) w globals.css.
    <div data-settings-v3 className="overflow-hidden rounded-[26px] border border-border bg-surface md:grid md:grid-cols-[290px_minmax(0,1fr)]">
      <div className="bg-nav-panel px-4 pb-4 pt-6 sm:px-8 md:px-[22px] md:py-10">
        <h1 className="px-3 text-[25px] font-bold leading-tight tracking-[-0.02em]">Ustawienia</h1>
        {domain && (
          <p translate="no" className="px-3 pt-0.5 text-[13px] text-muted [overflow-wrap:anywhere]">
            {domain.name}
          </p>
        )}
        <nav aria-label="Sekcje ustawień" data-settings-nav className="mt-4 md:mt-6">
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-8 sm:px-8 md:mx-0 md:flex-col md:gap-1 md:overflow-visible md:px-0 md:pb-0">
            {SECTIONS.map((item) => {
              const active = item.id === section;
              return (
                <li key={item.id} className="shrink-0">
                  <a
                    href={sectionHref(item.id)}
                    aria-current={active ? 'page' : undefined}
                    onClick={(event) => onNavClick(event, item.id)}
                    className={`flex h-11 items-center gap-3 whitespace-nowrap rounded-pill px-4 font-semibold md:rounded-[10px] md:px-3.5 ${FOCUS_RING} ${
                      active ? 'bg-accent-solid text-white' : 'text-muted hover:bg-hover hover:text-ink max-md:bg-raised'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${active ? 'bg-white ring-[3px] ring-white/30' : item.dot}`}
                    />
                    {item.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className="flex min-w-0 flex-col px-4 pt-6 sm:px-8 md:min-h-[640px] md:px-14 md:pb-10 md:pt-10">
        {SECTIONS.map((item) => {
          const active = item.id === section;
          return (
            <section
              key={item.id}
              aria-labelledby={`ustawienia-${item.id}-naglowek`}
              hidden={!active}
              className={active ? 'flex max-w-[820px] flex-1 flex-col max-md:pb-6' : 'hidden'}
            >
              <h2
                id={`ustawienia-${item.id}-naglowek`}
                ref={(element) => {
                  headingRefs.current[item.id] = element;
                }}
                tabIndex={-1}
                className={`border-b border-border pb-5 text-[26px] font-extrabold tracking-[-0.02em] ${FOCUS_RING}`}
              >
                {item.label}
              </h2>
              {panels[item.id]}
              {/* Stopka tylko w aktywnej sekcji z polami do zapisania (jeden region komunikatów na stronie). */}
              {active && SECTION_FIELDS[item.id] && footer}
            </section>
          );
        })}
      </div>

      {pending && (
        <ConfirmDialog
          id="niezapisane-zmiany"
          title="Masz niezapisane zmiany"
          cancelLabel="Zostań"
          confirmLabel="Odrzuć zmiany"
          confirmVariant="danger"
          onConfirm={confirmLeave}
          onCancel={stay}
        >
          <p>Jeśli przejdziesz dalej, zmiany w sekcji „{sectionLabel(section)}” przepadną. Żeby je zachować, wróć i kliknij „Zapisz”.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function ReadOnlyField({ id, name, label, value, numeric }: { id: string; name: string; label: string; value: string; numeric?: boolean }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type="text"
        autoComplete="off"
        readOnly
        value={value}
        title={value}
        className={`${FIELD_CLASS} truncate ${numeric ? 'tabular-nums' : ''}`}
      />
    </div>
  );
}

/** „Twoje konto”: sesje i „Wyloguj wszędzie” - akcja natychmiastowa z oknem potwierdzenia (kończy też bieżącą sesję, B-190). */
function AccountSection() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<LiveMessage>(null);

  async function logoutAll() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/auth/logout-all', { method: 'POST' });
      if (!response.ok) {
        setMessage({ kind: 'error', text: 'Nie udało się wylogować ze wszystkich urządzeń. Spróbuj ponownie.' });
        setConfirming(false);
        return;
      }
      router.push('/login');
      router.refresh();
    } catch {
      setMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.' });
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Subsection title="Sesje" description="Urządzenia i przeglądarki, na których jesteś zalogowany(-a).">
      <p className="text-sm text-muted">
        Wyloguje Cię ze wszystkich urządzeń i przeglądarek, także tej. Użyj tego, gdy zgubisz urządzenie albo podejrzewasz, że ktoś ma dostęp do
        Twojego konta.
      </p>
      <Button variant="secondary" className="mt-3" onClick={() => setConfirming(true)}>
        Wyloguj wszędzie
      </Button>
      <LiveRegion message={message} className="mt-2" />
      {confirming && (
        <ConfirmDialog
          id="wyloguj-wszedzie"
          title="Wylogować ze wszystkich urządzeń?"
          confirmLabel="Tak, wyloguj wszędzie"
          confirmVariant="danger"
          busy={busy}
          onConfirm={() => void logoutAll()}
          onCancel={() => setConfirming(false)}
        >
          <p>Na pewno? Wylogujesz też tę przeglądarkę.</p>
        </ConfirmDialog>
      )}
    </Subsection>
  );
}
