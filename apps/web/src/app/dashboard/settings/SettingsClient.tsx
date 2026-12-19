'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import PageHeader from '@/components/ui/PageHeader';
import { DEFAULT_TIMEZONE } from '@/lib/datetime';
import type { OrganizationOverview } from '@/lib/organization';
import type { PersonalResultsSettings, VisibilityAuditEntry } from '@/lib/phishing-types';
import type { SettingsHistoryPage } from '@/lib/settings-history';
import { Bell, Building2, CalendarClock, KeyRound, Lock, LogOut, Mail, MonitorSmartphone, ShieldCheck, UserRound, Users } from '@/components/icons';
import OrganizationLogoField from './OrganizationLogoField';
import Pill from '@/components/ui/Pill';
import { Role } from '@cyberszkolo/shared';
import { ROLE_LABELS } from '@/lib/users-types';
import MicrosoftSsoSettings from './MicrosoftSsoSettings';
import type { SsoStatus } from '@/lib/sso-status';
import OutlookAddinSettings from './OutlookAddinSettings';
import PhishingResultsSettings from './PhishingResultsSettings';
import SettingsHistory, { HistoryCard } from './SettingsHistory';
import { SECTIONS, parseSection, sectionHref, sectionLabel, type SectionId } from './sections';
import {
  ConfirmDialog,
  FIELD_CLASS,
  FieldError,
  LiveRegion,
  SettingsSection,
  SettingsFooter,
  SwitchList,
  SwitchRow,
  type LiveMessage,
} from './settings-ui';

const COUNTRY_NAMES: Record<string, string> = { PL: 'Polska' };
const TIMEZONE_CHOICES = ['Europe/Warsaw', 'Europe/Berlin', 'Europe/London', 'Europe/Kyiv', 'UTC'];
/** Stały harmonogram przypomnień (D-233; zadanie w API, bez ustawienia). */
const REMINDER_SCHEDULE = ['Tydzień przed terminem', 'Dzień przed', 'Dzień po terminie'];

/** Granice nazwy wyświetlanej - jak w API (`UpdateOrganizationSettingsDto.name`). */
const ORGANIZATION_NAME_MIN = 2;
const ORGANIZATION_NAME_MAX = 255;

/** Wartości zapisywane przyciskiem „Zapisz” (sekcje ze stopką). `reminders` = null - ustawienie niedostępne (błąd API albo PENDING). */
interface Values {
  /** Nazwa wyświetlana organizacji (D-358). */
  name: string;
  timezone: string;
  selfJoin: boolean;
  leaderboard: boolean;
  ai: boolean;
  reminders: boolean | null;
}
type Field = keyof Values;

const SECTION_FIELDS: Partial<Record<SectionId, Field[]>> = {
  organizacja: ['name', 'timezone'],
  pracownicy: ['selfJoin', 'leaderboard'],
  powiadomienia: ['reminders'],
  // Ocena maila przez AI jest przełącznikiem w karcie dodatku Outlooka (D-356: zakładka „Bezpieczeństwo i integracje”).
  bezpieczenstwo: ['ai'],
};
/** Pola zapisywane jednym PATCH /organization/settings (API przyjmuje kilka naraz). Przypomnienia mają osobny PUT. */
const ORG_API_FIELD: Partial<Record<Field, string>> = {
  name: 'name',
  timezone: 'timezone',
  selfJoin: 'selfJoinEnabled',
  leaderboard: 'leaderboardEnabled',
  ai: 'mailAnalysisAiEnabled',
};
/** Id kontrolek - fokus na pierwszy błąd po „Zapisz”. */
const FIELD_INPUT_ID: Record<Field, string> = {
  name: 'ustawienia-nazwa',
  timezone: 'ustawienia-strefa',
  selfJoin: 'ustawienia-samodzielne-dolaczanie',
  leaderboard: 'ustawienia-ranking',
  ai: 'ustawienia-ocena-ai',
  reminders: 'ustawienia-przypomnienia',
};

const NETWORK_ERROR = 'Nie udało się połączyć z serwerem. Sprawdź połączenie i kliknij „Zapisz zmiany” ponownie.';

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
  /** Logowanie kontem Microsoft (D-322); null - nie udało się wczytać albo organizacja PENDING; brak propa = karta ukryta. */
  sso?: SsoStatus | null;
  /** E-mail i rola zalogowanej osoby (z tokenu) - karta „Profil”. */
  userEmail?: string | null;
  userRole?: Role | null;
}

const ROLE_NAMES: Record<Role, string> = {
  ...ROLE_LABELS,
  [Role.SUPER_ADMIN]: 'Super administrator',
};

/**
 * Ustawienia organizacji (D-291, układ D-314, makieta D-356): zakładki bez ikon pod tytułem (`?sekcja=`), każda część sekcji w osobnej karcie i osobna
 * karta „Historia zmian”. Zmiany przełączników i strefy czasowej zostają lokalne do „Zapisz zmiany” (karta ze stopką); „Wyloguj wszędzie”, włączenie wyników
 * osobowych i odłączenie dodatku to akcje natychmiastowe z oknem potwierdzenia. Wyjście z sekcji albo ze strony z niezapisanymi zmianami
 * pyta o potwierdzenie (nawigacja w sekcjach, wstecz/dalej, linki strony, zamknięcie karty).
 */
export default function SettingsClient({
  organization,
  initialSection,
  remindersEnabled,
  personalResults,
  history,
  sso,
  userEmail,
  userRole,
}: SettingsClientProps) {
  const router = useRouter();
  const isPending = organization.status === 'PENDING_DOMAIN_VERIFICATION';
  const domainVerified = organization.domain?.verified === true;
  const timezoneForDates = organization.timezone ?? DEFAULT_TIMEZONE;

  const initialValues: Values = {
    name: organization.name,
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
    // Nazwa: sprawdzenie przed wysłaniem (API i tak waliduje) - komunikat przy polu zamiast ogólnego błędu serwera.
    if (fields.includes('name')) {
      const length = draft.name.trim().length;
      if (length < ORGANIZATION_NAME_MIN || length > ORGANIZATION_NAME_MAX) {
        setErrors({ name: `Nazwa musi mieć od ${ORGANIZATION_NAME_MIN} do ${ORGANIZATION_NAME_MAX} znaków.` });
        setMessage({ kind: 'error', text: 'Popraw zaznaczone pole i kliknij „Zapisz zmiany” ponownie.' });
        setFocusField('name');
        return;
      }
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
          body: JSON.stringify(Object.fromEntries(orgFields.map((field) => [ORG_API_FIELD[field], field === 'name' ? draft.name.trim() : draft[field]]))),
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          const text = apiError(data, 'Nie udało się zapisać. Spróbuj ponownie za chwilę.');
          // Odmowa walidacji przy zapisie nazwy razem z innym polem dotyczy nazwy (pozostałe pola to wybór z listy) - komunikat
          // API trafia tylko pod nazwę, a reszta dostaje informację, że nic nie zapisano (jedno żądanie = wszystko albo nic).
          const nameRejected = response.status === 400 && orgFields.includes('name') && orgFields.length > 1;
          for (const field of orgFields) nextErrors[field] = nameRejected && field !== 'name' ? 'Nie zapisano. Popraw nazwę wyświetlaną i zapisz ponownie.' : text;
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
      setMessage({ kind: 'error', text: 'Nie wszystko zapisano. Popraw zaznaczone ustawienia i kliknij „Zapisz zmiany” ponownie.' });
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
      <SettingsSection
        id="dane-organizacji"
        icon={Building2}
        title="Dane organizacji"
        description="Dane firmy z rejestracji, logo, domena i strefa czasowa."
        footer={section === 'organizacja' ? footer : undefined}
      >
        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
          {/* Makieta D-356: nazwa i logo w jednym wierszu. Nazwa wyświetlana jest edytowalna i zapisywana stopką „Zapisz zmiany”
              (D-358; dane rejestrowe niżej - nie); logo to akcja natychmiastowa (jak avatar). */}
          <div className="min-w-0">
            <label htmlFor={FIELD_INPUT_ID.name} className="mb-1.5 block text-[13px] font-medium text-ink-2">
              Nazwa wyświetlana
            </label>
            <input
              id={FIELD_INPUT_ID.name}
              name="nazwaWyswietlana"
              type="text"
              autoComplete="off"
              maxLength={ORGANIZATION_NAME_MAX}
              value={draft.name}
              onChange={(event) => setField('name', event.target.value)}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? 'ustawienia-nazwa-opis ustawienia-nazwa-blad' : 'ustawienia-nazwa-opis'}
              className={FIELD_CLASS}
            />
            <p id="ustawienia-nazwa-opis" className="mt-1.5 text-[13px] leading-relaxed text-muted">
              {/* D-318: bez danych firmy jedno zdanie pod polem zamiast samotnego tekstu obok i osobnej linii „napisz do nas”. */}
              Widoczna w panelu, zaproszeniach i na nowych certyfikatach.{billing ? '' : ' Brak danych rejestrowych. Aby je uzupełnić, napisz do nas.'}
            </p>
            <FieldError id="ustawienia-nazwa-blad" message={errors.name} />
          </div>
          <OrganizationLogoField organizationName={saved.name} initialHash={organization.logo?.hash ?? null} />
          {billing && (
            <>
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
              <p className="-mt-1 text-[13px] leading-relaxed text-muted sm:col-span-2">Zmiana danych firmy: napisz do nas.</p>
            </>
          )}

          <div className="min-w-0 border-t border-border pt-4 sm:col-span-2 sm:grid sm:grid-cols-2 sm:gap-x-5">
            <div className="min-w-0">
              {domain ? (
                <>
                  <label htmlFor="ustawienia-domena" className="mb-1.5 block text-[13px] font-medium text-ink-2">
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
                      // Miejsce na kłódkę po lewej (domeny nie zmienia się tutaj) i znacznik stanu po prawej (najdłuższy ~170 px).
                      className={`${FIELD_CLASS} truncate pl-10 ${domain.verified ? 'pr-36' : 'pr-48'}`}
                    />
                    <Lock aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <span id="ustawienia-domena-stan" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                      <Pill tone={domain.verified ? 'ok' : 'warn'} dot>
                        {domain.verified ? 'zweryfikowana' : 'czeka na weryfikację'}
                      </Pill>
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
            <div className="mt-4 min-w-0 sm:mt-0">
              <label htmlFor={FIELD_INPUT_ID.timezone} className="mb-1.5 block text-[13px] font-medium text-ink-2">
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
              <p id="ustawienia-strefa-opis" className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Na razie aplikacja pokazuje czas w strefie {DEFAULT_TIMEZONE}. Wybrana zacznie obowiązywać wkrótce.
              </p>
              <FieldError id="ustawienia-strefa-blad" message={errors.timezone} />
            </div>
          </div>
        </div>
      </SettingsSection>
    ),
    pracownicy: (
      <>
        <SettingsSection
          id="dolaczanie-widocznosc"
          icon={Users}
          title="Dołączanie i widoczność"
          description="Jak pracownicy trafiają do organizacji i co widzą."
          footer={section === 'pracownicy' ? footer : undefined}
        >
          <SwitchList>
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
                domainVerified ? (
                  <>
                    Osoby z domeny <span translate="no">{domain?.name ?? 'firmowej'}</span> dołączą bez zaproszenia. Zacznie działać wkrótce,
                    wybór zapamiętamy.
                  </>
                ) : (
                  'Ta opcja będzie dostępna po zweryfikowaniu domeny.'
                )
              }
            />
            <SwitchRow
              id={FIELD_INPUT_ID.leaderboard}
              name="ranking"
              label="Pokazuj ranking organizacji"
              checked={draft.leaderboard}
              onChange={(next) => setField('leaderboard', next)}
              error={errors.leaderboard}
              description="Pracownicy widzą pierwszą dwudziestkę i własne miejsce: imię i nazwisko, dział, poziom, XP (łącznie, z miesiąca i tygodnia), ukończone moduły i przypięte odznaki. Tylko w Twojej organizacji. Poinformuj o tym pracowników."
            />
          </SwitchList>
        </SettingsSection>
      </>
    ),
    bezpieczenstwo: (
      <>
        {/* Logowanie kontem Microsoft (D-322, D-325): pierwsza karta, poza kartami zapisywanymi stopką „Zapisz zmiany” - jej akcje
            działają od razu. Po weryfikacji domeny (API odrzuca organizację PENDING). */}
        {isPending ? (
          <SettingsSection id="logowanie-microsoft" icon={KeyRound} title="Logowanie kontem Microsoft">
            <p className="text-sm text-muted">Logowanie kontem Microsoft będzie dostępne po zweryfikowaniu domeny.</p>
          </SettingsSection>
        ) : (
          sso !== undefined && <MicrosoftSsoSettings initialStatus={sso} timezone={timezoneForDates} />
        )}
        {/* Dodatek Outlook (D-285): po weryfikacji domeny (API nie wydaje tokenów organizacji PENDING). */}
        {isPending ? (
          <SettingsSection id="outlook" icon={Mail} title="Przycisk „Zgłoś phishing” w Outlooku">
            <p className="text-sm text-muted">Dodatek będzie dostępny po zweryfikowaniu domeny.</p>
          </SettingsSection>
        ) : (
          <OutlookAddinSettings aiEnabled={draft.ai} onAiChange={(next) => setField('ai', next)} aiError={errors.ai} />
        )}
        {/* Przełącznik oceny AI (w karcie dodatku) zapisuje przycisk w osobnym pasku pod kartami - karta dodatku ma własną treść i akcje
            natychmiastowe. Na telefonie przyklejony do dołu ekranu. Przed weryfikacją domeny nie ma czego zapisywać. */}
        {/* D-318: pod kolumną kart (od `lg` 8/12 po prawej), bez linii nad sobą (linie rysują się tylko między częściami).
            Odstęp pod paskiem dopiero od md - na telefonie padding elementu sticky podniósłby pasek nad dolną krawędź ekranu. */}
        {section === 'bezpieczenstwo' && !isPending && (
          <div className="md:pb-8 max-md:sticky max-md:bottom-0 max-md:z-10 lg:grid lg:grid-cols-12 lg:gap-x-8">
            <div className="rounded-card border border-border bg-surface lg:col-span-8 lg:col-start-5 [&>div]:rounded-t-card [&>div]:border-t-0">
              {footer}
            </div>
          </div>
        )}
      </>
    ),
    powiadomienia: (
      <SettingsSection
        id="przypomnienia"
        icon={Bell}
        title="Przypomnienia e-mail"
        description="Do osób z nieukończonym kursem, w godzinach 8-18."
        footer={section === 'powiadomienia' && draft.reminders !== null ? footer : undefined}
      >
        {draft.reminders === null ? (
          <p className="text-sm text-muted">
            {isPending ? 'Przypomnienia będą dostępne po zweryfikowaniu domeny.' : 'Nie udało się wczytać ustawienia przypomnień. Odśwież stronę za chwilę.'}
          </p>
        ) : (
          <>
            <SwitchList>
              <SwitchRow
                id={FIELD_INPUT_ID.reminders}
                name="przypomnienia"
                label="Wysyłaj przypomnienia e-mailem"
                checked={draft.reminders}
                onChange={(next) => setField('reminders', next)}
                error={errors.reminders}
                description="Automatycznie, według stałego harmonogramu poniżej."
              />
            </SwitchList>
            {/* Harmonogram jest stały (API nie pozwala go zmieniać) - chipy tylko informują, nie są przyciskami. */}
            <div className={`mt-3 border-t border-border pt-4 ${draft.reminders ? '' : 'opacity-60'}`}>
              <p id="harmonogram-przypomnien" className="text-[13px] font-medium text-muted">
                Harmonogram
              </p>
              <ul aria-labelledby="harmonogram-przypomnien" className="mt-2 flex flex-wrap gap-2">
                {REMINDER_SCHEDULE.map((label) => (
                  <li key={label} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-raised px-3 text-[13px] font-medium">
                    <CalendarClock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </SettingsSection>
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
      <SettingsSection id="wyniki-osobowe" icon={ShieldCheck} title="Wyniki osobowe symulacji">
        <p className="text-sm text-muted">
          {isPending ? 'Ustawienie będzie dostępne po zweryfikowaniu domeny.' : 'Nie udało się wczytać ustawienia. Odśwież stronę za chwilę.'}
        </p>
      </SettingsSection>
    ),
    konto: <AccountSection userEmail={userEmail ?? null} roleName={userRole ? (ROLE_NAMES[userRole] ?? null) : null} organizationName={saved.name} />,
  };

  // „Historia zmian” (D-246) dotyczy ustawień organizacji - osobna karta pod sekcjami organizacji (nie pod „Twoje konto” ani „Prywatność
  // wyników”, która ma własny dziennik wglądów).
  const showHistory = section === 'organizacja' || section === 'pracownicy' || section === 'powiadomienia' || section === 'bezpieczenstwo';

  return (
    // data-settings-v3: zaczepienie stylów strony (scroll-padding pod przyklejoną stopką, touch-action) w globals.css.
    // Karty z promieniem 12 px jak pozostałe strony wg makiet (D-351..D-356).
    <div data-settings-v3 className="[--r-card:12px]">
      {/* Makieta D-356: duży tytuł z podtytułem bez ścieżki, pod nim poziome zakładki bez ikon (aktywna - fiolet i podkreślenie); linki
          z `?sekcja=` (nawigacja, nie filtr). */}
      <PageHeader large title="Ustawienia" subtitle="Zarządzanie kontem organizacji, domenami, integracjami i bezpieczeństwem." />
      {/* Wygląd jak wspólne `Tabs` (D-314), ale zwykłe <a> z własną obsługą kliknięcia: przejście między sekcjami pyta o niezapisane zmiany. */}
      <nav aria-label="Sekcje ustawień" data-settings-nav className="mb-8 overflow-x-auto border-b border-border">
        <ul className="flex gap-7">
          {SECTIONS.map((item) => {
            const active = item.id === section;
            return (
              <li key={item.id} className="shrink-0">
                <a
                  href={sectionHref(item.id)}
                  aria-current={active ? 'page' : undefined}
                  onClick={(event) => onNavClick(event, item.id)}
                  // Kreska aktywnej zakładki jako `after:` wewnątrz linku - `overflow-x-auto` nawigacji uciąłby kreskę z ujemnym marginesem.
                  className={`relative inline-flex h-12 items-center gap-2 whitespace-nowrap text-[15px] font-medium transition-colors ${FOCUS_RING} focus-visible:outline-offset-[-2px] ${
                    active
                      ? 'text-accent after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent'
                      : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  {item.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* D-318: sekcje w dwóch kolumnach (opis | karta), rozdzielone cienką linią - także „Historia zmian” pod sekcjami zakładki. */}
      <div>
        {SECTIONS.map((item) => {
          const active = item.id === section;
          return (
            <section key={item.id} aria-labelledby={`ustawienia-${item.id}-naglowek`} hidden={!active} className={active ? undefined : 'hidden'}>
              {/* Nazwa sekcji jest w zakładkach - nagłówek tylko dla czytnika ekranu (i cel fokusu po zmianie sekcji). */}
              <h2
                id={`ustawienia-${item.id}-naglowek`}
                ref={(element) => {
                  headingRefs.current[item.id] = element;
                }}
                tabIndex={-1}
                className="sr-only"
              >
                {item.label}
              </h2>
              {/* Osobny kontener: linie `divide-y` i `first:pt-0` liczą się od pierwszej części, nie od ukrytego nagłówka. */}
              {/* Linia tylko między częściami (nie `divide-y`: okno potwierdzenia bez portalu też jest dzieckiem i dostałoby ramkę). */}
              <div className="[&>[data-settings-section]~[data-settings-section]]:border-t [&>[data-settings-section]~[data-settings-section]]:border-border">
                {panels[item.id]}
              </div>
            </section>
          );
        })}

        {showHistory && (history || !isPending) && (
          // Linia jak między częściami; `pt-8` zastępuje górny margines sekcji (ta jest tu pierwsza, więc `first:pt-0`).
          // W „Bezpieczeństwie i integracjach” na telefonie przyklejona stopka nie ma odstępu pod sobą (sticky) - odstęp nad linią daje ta sekcja.
          <div className={`border-t border-border pt-8 ${section === 'bezpieczenstwo' ? 'max-md:mt-8' : ''}`}>
            {history ? (
              // key = najnowszy wpis: po zapisie (router.refresh) nowa pierwsza strona zastępuje stan listy (także dociągnięte starsze).
              <SettingsHistory key={history.items[0]?.id ?? 'pusto'} initial={history} timezone={timezoneForDates} />
            ) : (
              <HistoryCard>
                <p className="px-5 py-5 text-sm text-muted sm:px-6">Nie udało się wczytać historii zmian. Odśwież stronę za chwilę.</p>
              </HistoryCard>
            )}
          </div>
        )}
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
          <p>Jeśli przejdziesz dalej, zmiany w sekcji „{sectionLabel(section)}” przepadną. Żeby je zachować, wróć i kliknij „Zapisz zmiany”.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}


function ReadOnlyField({
  id,
  name,
  label,
  value,
  numeric,
  hint,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  numeric?: boolean;
  /** Zdanie pod polem (opis pola dla czytnika: aria-describedby). */
  hint?: string;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-ink-2">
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
        aria-describedby={hint ? `${id}-opis` : undefined}
        className={`${FIELD_CLASS} truncate ${numeric ? 'tabular-nums' : ''}`}
      />
      {hint && (
        <p id={`${id}-opis`} className="mt-1.5 text-[13px] leading-relaxed text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * „Twoje konto” (D-314): karta „Profil” (dane w kolumnach, tylko odczyt) i karta „Sesje” z „Wyloguj wszędzie” - akcja natychmiastowa z oknem
 * potwierdzenia (kończy też bieżącą sesję, B-190). Bez listy urządzeń i bez 2FA - API ich nie ma (decyzja w D-314, PR 6).
 */
function AccountSection({ userEmail, roleName, organizationName }: { userEmail: string | null; roleName: string | null; organizationName: string }) {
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

  const profile: { label: string; value: string; translate?: boolean }[] = [
    { label: 'E-mail', value: userEmail ?? '-', translate: false },
    { label: 'Rola', value: roleName ?? '-' },
    { label: 'Organizacja', value: organizationName },
  ];

  return (
    <>
      <SettingsSection id="profil" icon={UserRound} title="Profil" description="Dane Twojego konta.">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
          {profile.map((item) => (
            <div key={item.label} className="min-w-0">
              <dt className="text-[13px] font-medium text-muted">{item.label}</dt>
              <dd className="mt-1 text-[14.5px] font-medium [overflow-wrap:anywhere]" translate={item.translate === false ? 'no' : undefined}>
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </SettingsSection>

      <SettingsSection id="sesje" icon={MonitorSmartphone} title="Sesje" description="Wylogowanie ze wszystkich urządzeń.">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">Wylogowuje Cię ze wszystkich urządzeń, także tego.</p>
          <Button variant="dangerOutline" className="shrink-0" onClick={() => setConfirming(true)}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Wyloguj wszędzie
          </Button>
        </div>
        <LiveRegion message={message} className="mt-2 empty:mt-0 empty:min-h-0" />
      </SettingsSection>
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
    </>
  );
}
