'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Check, ChevronDown, ChevronRight, Eye } from '@/components/icons';
import Button, { ButtonLink } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import { SearchInput } from '@/components/ui/Fields';
import PageHeader from '@/components/ui/PageHeader';
import Pill from '@/components/ui/Pill';
import { NEW_CAMPAIGN_BREADCRUMBS } from './campaigns-url';
import { DEFAULT_TIMEZONE, formatDateRange, formatDateTime, isoToZonedInput, zonedInputToIso } from '@/lib/datetime';
import type { Audience, AudienceType, CampaignDraft, CampaignDraftUser, PhishingConfig, PhishingTemplate } from '@/lib/phishing-types';
import type { DepartmentOption, UserListItem, UsersListResponse } from '@/lib/users-types';
import { plural } from '@/lib/plural';
import { difficultyHint, type SimulationDifficulty } from '@/lib/simulation-difficulty';
import { untrustedText } from '@/lib/untrusted-text';
import { parseWizardDraft, parseWizardStep, WIZARD_DRAFT_KEY, WIZARD_SERVER_DRAFT_PARAM, WIZARD_STEP_PARAM, wizardStepSearch } from './wizard-state';

/** Indeks kroku „Okno wysyłki”. */
const WINDOW_STEP = 2;

// `title` - nagłówek karty kroku, `hint` - podtytuł strony „Krok N z 4 · …” (D-336, makieta „nowa kampania”).
const STEPS = [
  { label: 'Szablon', next: 'szablon', title: 'Ustawienia kampanii', hint: 'Wybierz szablon wiadomości i nazwij kampanię' },
  { label: 'Odbiorcy', next: 'odbiorcy', title: 'Odbiorcy', hint: 'Wybierz, kto dostanie wiadomość' },
  { label: 'Okno wysyłki', next: 'okno wysyłki', title: 'Okno wysyłki', hint: 'Ustal, kiedy wiadomości mogą zostać wysłane' },
  { label: 'Podgląd i uruchomienie', next: 'podgląd i uruchomienie', title: 'Podgląd i uruchomienie', hint: 'Sprawdź ustawienia i uruchom kampanię' },
] as const;
// Formularz wg wzoru `szablon-saas/Add-Customer` i `Create-Invoice` (redesign saas 4.5, D-311): etykieta nad polem, pole 48 px z ramką
// (kontrast granicy pola 3:1 - samo wypełnienie bez ramki nie wystarcza), nagłówki kart 22 px, para przycisków na dole.
const FIELD_LABEL = 'block text-sm font-medium text-ink-2';
const FIELD = 'mt-2 h-12 w-full rounded-btn border border-border-strong bg-field px-4 text-sm font-normal focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40';
const CARD_TITLE = 'text-[22px] font-bold leading-tight tracking-[-0.02em]';
const HOUR = 3_600_000;
const LEAVE_WARNING = 'Kampania nie została uruchomiona. Jeśli wyjdziesz, wpisane dane przepadną. Wyjść z kreatora?';

// Podgląd treści: placeholder linku zastępujemy atrapą (nic nie jest klikalne w sandboxowanym iframe). Dokument ma stałe jasne kolory
// (te same co `mail` / `mail-ink` w tailwind.config.ts) - mail i lekcja wyglądają tak samo w obu motywach panelu.
function frameDocument(html: string): string {
  const body = html.split('href="{{trackingLink}}"').join('href="#"');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="light"></head><body style="margin:0;font-family:sans-serif;font-size:14px;line-height:1.5;color:#16111e;background:#f4f1f9">${body}</body></html>`;
}

function userLabel(user: CampaignDraftUser): string {
  return untrustedText([user.firstName, user.lastName].filter(Boolean).join(' ')) || user.email;
}

export default function CampaignWizard({
  templates,
  departments,
  config,
  timeZone = DEFAULT_TIMEZONE,
  initialTemplateId = null,
  draft = null,
}: {
  /**
   * Szkic z serwera (D-357, `?szkic=<id>`): kreator startuje z jego danymi, „Zapisz szkic” nadpisuje ten szkic, a uruchomienie
   * kampanii go usuwa. Szablon i działy spoza bieżących list są pomijane.
   */
  draft?: CampaignDraft | null;
  templates: PhishingTemplate[];
  /** Z trudnością symulacji (D-242) - starsze API jej nie zwraca, wtedy linii podpowiedzi nie ma. */
  departments: (DepartmentOption & { simulationDifficulty?: SimulationDifficulty })[];
  config: PhishingConfig;
  timeZone?: string;
  /** Szablon zaznaczony na starcie („Użyj” w galerii, D-295); identyfikator spoza listy jest ignorowany. */
  initialTemplateId?: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const known = (id: string | null | undefined) => (id && templates.some((item) => item.id === id) ? id : null);
  // „Użyj” w galerii ma pierwszeństwo; potem szablon ze szkicu.
  const startTemplate = known(initialTemplateId) ?? known(draft?.templateId);
  const [templateId, setTemplateId] = useState<string | null>(startTemplate);
  const [name, setName] = useState(draft?.name ?? '');
  const [audienceType, setAudienceType] = useState<AudienceType>(draft?.audienceType ?? 'ALL');
  const [departmentIds, setDepartmentIds] = useState<string[]>(() =>
    (draft?.departmentIds ?? []).filter((id) => departments.some((department) => department.id === id)),
  );
  const [selectedUsers, setSelectedUsers] = useState<CampaignDraftUser[]>(draft?.users ?? []);
  // Szkic na serwerze: z adresu albo po pierwszym „Zapisz szkic” w tej wizycie.
  const [draftId, setDraftId] = useState<string | null>(draft?.id ?? null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftNotice, setDraftNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<UserListItem[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [countError, setCountError] = useState<string | null>(null);
  // Pola datetime-local to czas ścienny w strefie ORGANIZACJI (nie przeglądarki) - patrz lib/datetime.ts.
  // Okno ze szkicu tylko w komplecie (obie daty); inaczej domyślne „od zaraz, 8 godzin”.
  const draftWindow = draft?.windowStart && draft.windowEnd ? { start: draft.windowStart, end: draft.windowEnd } : null;
  const [windowStart, setWindowStart] = useState(() => isoToZonedInput(draftWindow?.start ?? new Date(Date.now() + 5 * 60_000), timeZone));
  const [windowEnd, setWindowEnd] = useState(() => isoToZonedInput(draftWindow?.end ?? new Date(Date.now() + 8 * HOUR), timeZone));
  // Czy okno jest wyborem administratora (ze szkicu, po dojściu do kroku „Okno wysyłki” albo po zmianie pól) - samo okno domyślne
  // „od zaraz” nie trafia do szkicu (po kilku godzinach byłoby w przeszłości, a lista nie pokazałaby „Okno do ustalenia”).
  const [windowChosen, setWindowChosen] = useState(draftWindow !== null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [launched, setLaunched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // „Dalej” zawsze aktywne (B-190 pkt d): kliknięcie bez kompletu danych pokazuje, czego brakuje, przy polu - zamiast cicho wyłączonego
  // przycisku. Błędy kroku widać dopiero po pierwszej próbie przejścia dalej.
  const [attempted, setAttempted] = useState(false);
  const [counting, setCounting] = useState(false);
  // Najdalszy krok osiągnięty przyciskiem „Dalej” w tej wizycie - wyżej nie wpuszcza ani adres, ani lista kroków.
  const [reached, setReached] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const firstTemplateRef = useRef<HTMLInputElement>(null);

  const template = templates.find((item) => item.id === templateId) ?? null;
  const audience: Audience =
    audienceType === 'ALL'
      ? { type: 'ALL' }
      : audienceType === 'DEPARTMENTS'
        ? { type: 'DEPARTMENTS', departmentIds }
        : { type: 'USERS', userIds: selectedUsers.map((user) => user.id) };
  const audienceReady = audienceType === 'ALL' || (audienceType === 'DEPARTMENTS' ? departmentIds.length > 0 : selectedUsers.length > 0);
  // Podpowiedź trudności (D-242): tylko tekst przy wyborze odbiorców - nie trafia do kampanii.
  const difficultyLine =
    audienceType === 'ALL'
      ? difficultyHint(departments, 'Trudność symulacji działów')
      : audienceType === 'DEPARTMENTS'
        ? difficultyHint(
            departments.filter((department) => departmentIds.includes(department.id)),
            'Trudność dla wybranych działów',
          )
        : null;

  const startDate = new Date(zonedInputToIso(windowStart, timeZone) ?? Number.NaN);
  const endDate = new Date(zonedInputToIso(windowEnd, timeZone) ?? Number.NaN);
  const windowValid =
    Number.isFinite(startDate.getTime()) &&
    Number.isFinite(endDate.getTime()) &&
    endDate.getTime() - startDate.getTime() >= 10 * 60_000 &&
    endDate.getTime() - startDate.getTime() <= 30 * 24 * HOUR &&
    endDate.getTime() > Date.now();
  const nameValid = name.trim().length >= 2;
  // !counting: w trakcie przeliczania (zmiana grona) stara liczba nie może przepuścić dalej.
  const stepValid = [Boolean(template) && nameValid, audienceReady && !counting && count !== null && count > 0, windowValid];
  // Krok i jest dostępny, gdy był już osiągnięty i wszystkie wcześniejsze są poprawne (zmiana danych wstecz zamyka dalsze kroki).
  const canReach = (index: number) => index <= reached && stepValid.slice(0, index).every(Boolean);
  let maxReachable = 0;
  while (maxReachable < STEPS.length - 1 && canReach(maxReachable + 1)) maxReachable += 1;
  // Krok z adresu (`?krok=`), ale nigdy dalej niż pozwalają dane - „dalej” w przeglądarce nie ominie walidacji.
  const requestedStep = parseWizardStep(searchParams.get(WIZARD_STEP_PARAM));
  const step = Math.min(requestedStep, maxReachable);
  const canNext = step < STEPS.length - 1 && stepValid[step];

  // Z którego kroku „Dalej” wpisał bieżący wpis historii. „Wstecz” w kreatorze cofa wtedy historię (history.back) zamiast dopisywać
  // nowy wpis - inaczej wstecz w przeglądarce po „Wstecz” prowadziłby z powrotem do przodu. Nawigacja przeglądarką zeruje znacznik.
  const pushedFrom = useRef<number | null>(null);
  useEffect(() => {
    const onPopState = () => {
      pushedFrom.current = null;
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function goTo(index: number) {
    setReached((current) => Math.max(current, index));
    if (index >= WINDOW_STEP) setWindowChosen(true);
    window.history.pushState(null, '', `${pathname}${wizardStepSearch(window.location.search, index)}`);
    pushedFrom.current = step;
  }

  function goBack() {
    if (pushedFrom.current === step - 1) {
      pushedFrom.current = null;
      window.history.back();
      return;
    }
    pushedFrom.current = null;
    window.history.replaceState(null, '', `${pathname}${wizardStepSearch(window.location.search, step - 1)}`);
  }

  // Zmiana nazwy, szablonu, grona albo okna (np. po powrocie z kroku 4 listą kroków) zdejmuje potwierdzenie - admin potwierdza to,
  // co widzi.
  const audienceKey = JSON.stringify(audience);
  useEffect(() => {
    setAcknowledged(false);
  }, [name, templateId, audienceKey, windowStart, windowEnd]);

  // Adres wskazuje krok niedostępny (odświeżenie na kroku 3, „dalej” w przeglądarce po zmianie danych) - wyrównujemy go do kroku,
  // który faktycznie widać, bez nowego wpisu w historii.
  useEffect(() => {
    if (requestedStep !== step) {
      window.history.replaceState(null, '', `${pathname}${wizardStepSearch(window.location.search, step)}`);
    }
  }, [pathname, requestedStep, step]);

  // Zmiana kroku: fokus na nagłówek nowego kroku (czytnik wie, że treść się zmieniła), błędy z poprzedniego kroku znikają. Porównanie z
  // poprzednim krokiem (nie flaga „pierwszy render”) - podwójne uruchomienie efektu w StrictMode nie przenosi fokusu na starcie.
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    setAttempted(false);
    stepHeadingRef.current?.focus();
  }, [step]);

  // Szkic z sessionStorage (same identyfikatory) - raz, po zamontowaniu (sessionStorage nie istnieje przy renderze na serwerze).
  // Szablon z „Użyj” w galerii (`?szablon=`) ma pierwszeństwo przed szkicem.
  useEffect(() => {
    if (draftLoaded) return;
    // Szkic z serwera (D-357) jest pełniejszy i świeższy niż pamięć karty - sessionStorage go nie nadpisuje.
    if (draft) {
      setDraftLoaded(true);
      return;
    }
    try {
      const draft = parseWizardDraft(
        window.sessionStorage.getItem(WIZARD_DRAFT_KEY),
        templates.map((item) => item.id),
        departments.map((department) => department.id),
      );
      if (draft) {
        if (!startTemplate && draft.templateId) setTemplateId(draft.templateId);
        setAudienceType(draft.audienceType);
        setDepartmentIds(draft.departmentIds);
      }
    } catch {
      // brak dostępu do sessionStorage (tryb prywatny, blokada) - kreator działa bez szkicu
    }
    setDraftLoaded(true);
  }, [departments, draft, draftLoaded, startTemplate, templates]);

  // Kreator ze szkicem na serwerze (wczytanym albo właśnie zapisanym, D-357) nie używa pamięci karty i ją czyści: inaczej wybory
  // szkicu trafiłyby do następnej „Nowej kampanii” (wyjście po zapisie nie pyta o potwierdzenie, więc nic by ich nie usunęło).
  const draftJson = JSON.stringify({ templateId, audienceType, departmentIds });
  useEffect(() => {
    if (!draftLoaded || launched) return;
    try {
      if (draftId) window.sessionStorage.removeItem(WIZARD_DRAFT_KEY);
      else window.sessionStorage.setItem(WIZARD_DRAFT_KEY, draftJson);
    } catch {
      // jw.
    }
  }, [draftId, draftJson, draftLoaded, launched]);

  // Ostrzeżenie przy wyjściu z niezapisanymi zmianami: zamknięcie/odświeżenie karty (beforeunload) i linki w aplikacji (klik w <a> poza
  // kreatorem). Kroki kreatora to wpisy historii tej samej strony - ich nie blokujemy.
  const guard = dirty && !launched;
  useEffect(() => {
    if (!guard) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a[href]');
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin === window.location.origin && url.pathname === window.location.pathname) return;
      if (!window.confirm(LEAVE_WARNING)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // Potwierdzone wyjście = porzucony kreator: szkic też znika (zgodnie z treścią ostrzeżenia).
      try {
        window.sessionStorage.removeItem(WIZARD_DRAFT_KEY);
      } catch {
        // brak dostępu do sessionStorage
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [guard]);

  // Wyszukiwanie pracowników (tryb "wskazane osoby"); tylko aktywni mogą być odbiorcami - API i tak to egzekwuje.
  useEffect(() => {
    if (audienceType !== 'USERS' || search.trim().length < 2) {
      setFound([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/users?search=${encodeURIComponent(search.trim())}&pageSize=20`);
        const data: UsersListResponse | null = await response.json().catch(() => null);
        if (!cancelled && response.ok && data) {
          setFound(data.items.filter((user) => user.status === 'ACTIVE'));
        }
      } catch {
        // wyszukiwanie jest wygodą - błąd sieci nie blokuje kreatora
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [audienceType, search]);

  // Liczba odbiorców z serwera (jedyne źródło prawdy: aktywni pracownicy tej organizacji z wybranego grona). Liczona od pierwszego kroku
  // - lista kroków pokazuje ją przy „Odbiorcy”, a powrót do wcześniejszego kroku nie gubi liczby.
  useEffect(() => {
    if (!audienceReady) {
      setCount(null);
      setCounting(false);
      return;
    }
    let cancelled = false;
    setCountError(null);
    setCounting(true);
    (async () => {
      try {
        const response = await fetch('/api/phishing/campaigns/audience', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audience: JSON.parse(audienceKey) }),
        });
        const data = await response.json().catch(() => null);
        if (cancelled) return;
        if (response.ok) {
          setCount(data.count);
        } else {
          setCount(null);
          setCountError(data?.message ?? 'Nie udało się policzyć odbiorców.');
        }
      } catch {
        if (!cancelled) {
          // Bez starej liczby obok błędu (wcześniej zostawała z poprzedniego wyboru).
          setCount(null);
          setCountError('Nie udało się połączyć z serwerem.');
        }
      } finally {
        if (!cancelled) setCounting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [audienceKey, audienceReady]);

  function goNext() {
    if (canNext) {
      goTo(step + 1);
      return;
    }
    setAttempted(true);
    // Fokus na pierwsze pole z brakiem (krok 0: nazwa, potem szablon).
    if (step === 0) {
      if (!nameValid) nameRef.current?.focus();
      else if (!template) firstTemplateRef.current?.focus();
    }
  }

  async function launch() {
    if (!template) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch('/api/phishing/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          templateId: template.id,
          audience,
          windowStart: startDate.toISOString(),
          windowEnd: endDate.toISOString(),
          acknowledged: true,
          // Uruchomienie ze szkicu usuwa szkic po stronie API (w tej samej transakcji co kampania).
          ...(draftId ? { draftId } : {}),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.message ?? 'Nie udało się uruchomić kampanii.');
        return;
      }
      setLaunched(true);
      try {
        window.sessionStorage.removeItem(WIZARD_DRAFT_KEY);
      } catch {
        // jw.
      }
      router.push(`/dashboard/phishing/campaigns/${data.id}`);
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * „Zapisz szkic” (D-357): bieżące wybory na serwer - bez walidacji kroków (szkic może być niepełny). Okno tylko, gdy obie daty są
   * poprawne. Po zapisie wyjście z kreatora nie ostrzega o utracie danych (do następnej zmiany).
   */
  async function saveDraft() {
    if (savingDraft || submitting) return;
    setSavingDraft(true);
    setDraftNotice(null);
    const windowOk = windowChosen && Number.isFinite(startDate.getTime()) && Number.isFinite(endDate.getTime());
    try {
      const response = await fetch(draftId ? `/api/phishing/campaign-drafts/${draftId}` : '/api/phishing/campaign-drafts', {
        method: draftId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          templateId: template?.id ?? null,
          audience,
          windowStart: windowOk ? startDate.toISOString() : null,
          windowEnd: windowOk ? endDate.toISOString() : null,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.id !== 'string') {
        const message = Array.isArray(data?.message) ? data.message.join(' ') : data?.message;
        setDraftNotice({ kind: 'error', text: typeof message === 'string' && message ? message : 'Nie udało się zapisać szkicu. Spróbuj ponownie za chwilę.' });
        return;
      }
      if (!draftId) {
        // Pierwszy zapis: szkic trafia do adresu (bez nowego wpisu historii) - odświeżenie wczyta go z serwera, zamiast zgubić
        // nazwę i okno, a kolejne „Zapisz szkic” nie założy duplikatu.
        const params = new URLSearchParams(window.location.search);
        params.set(WIZARD_SERVER_DRAFT_PARAM, data.id);
        window.history.replaceState(null, '', `${pathname}?${params.toString()}`);
      }
      setDraftId(data.id);
      setDirty(false);
      setDraftNotice({ kind: 'ok', text: 'Szkic zapisany. Znajdziesz go w zakładce „Szkice” na liście kampanii.' });
    } catch {
      setDraftNotice({ kind: 'error', text: 'Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.' });
    } finally {
      setSavingDraft(false);
    }
  }

  // Wybrana wartość pod ukończonym krokiem na liście kroków.
  const audienceSummary =
    (audienceType === 'ALL'
      ? 'Wszyscy aktywni'
      : audienceType === 'DEPARTMENTS'
        ? `${departmentIds.length} ${plural(departmentIds.length, 'dział', 'działy', 'działów')}`
        : `${selectedUsers.length} ${plural(selectedUsers.length, 'wskazana osoba', 'wskazane osoby', 'wskazanych osób')}`) +
    (count !== null && !counting ? ` · ${count} ${plural(count, 'odbiorca', 'odbiorców', 'odbiorców')}` : '');
  const summaries: (string | null)[] = [
    template ? untrustedText(template.name) : null,
    audienceSummary,
    windowValid ? formatDateRange(startDate, endDate, timeZone) : null,
    null,
  ];

  return (
    <div className="space-y-5" onChangeCapture={() => setDirty(true)}>
      {/* Nagłówek w kreatorze (D-336): podtytuł zależy od kroku. „Wszystkie kampanie” to zwykły link - przy niezapisanych danych łapie
          go ostrzeżenie o wyjściu (nasłuch kliknięć w <a> poniżej). */}
      <PageHeader
        title={draftId ? 'Szkic kampanii' : 'Nowa kampania'}
        breadcrumbs={NEW_CAMPAIGN_BREADCRUMBS}
        subtitle={`Krok ${step + 1} z ${STEPS.length} · ${STEPS[step].hint}`}
        actions={
          <ButtonLink href="/dashboard/phishing/campaigns" variant="secondary">
            <ArrowLeft size={16} aria-hidden="true" />
            Wszystkie kampanie
          </ButtonLink>
        }
      />
      {!config.configured && (
        <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          Wysyłka symulacji nie jest skonfigurowana po stronie platformy ({config.reason ?? 'brak konfiguracji'}). Kampanii nie da się uruchomić.
        </p>
      )}
      {config.configured && !config.sendsRealMail && (
        <p className="rounded-btn bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">
          Tryb testowy: wiadomości NIE są wysyłane (transport „{config.transport}”).
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      {/* Telefon i tablet: sam pasek postępu zamiast listy kroków - numer kroku podaje już podtytuł nagłówka (D-336). */}
      <div className="lg:hidden" data-testid="wizard-progress">
        <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
          {STEPS.map((item, index) => (
            <span key={item.label} className={`h-1.5 rounded-full ${index <= step ? 'bg-accent-solid' : 'bg-raised'}`} />
          ))}
        </div>
      </div>

      {/* D-336 (makieta „nowa kampania”): kroki poziomo w karcie nad formularzem, połączone linią; pod nimi formularz kroku (7/12)
          i podgląd (5/12, przyklejony przy przewijaniu). */}
      <nav aria-label="Kroki kreatora" className="hidden rounded-card border border-border bg-surface px-4 py-3 shadow-card lg:block">
        <ol className="flex items-start gap-2">
            {STEPS.map((item, index) => {
              const current = index === step;
              const done = index !== step && index < STEPS.length - 1 && canReach(index + 1);
              // Klikalne tylko kroki ukończone (z ptaszkiem) - krok 4 z listy nigdy nie jest „ukończony”, więc nie wygląda jak przyszły i
              // nie jest przyciskiem.
              const clickable = !current && (index < step || done) && canReach(index) && !submitting;
              const summary = done ? summaries[index] : null;
              const content = (
                <>
                  {/* Fiolet tylko na bieżącym kroku (D-314); ukończone neutralne z ptaszkiem, przyszłe wyciszone. */}
                  <span
                    aria-hidden="true"
                    className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums ${
                      current ? 'border-accent-solid bg-accent-solid text-white' : done ? 'border-border-strong bg-raised text-ink' : 'border-border-strong bg-surface text-muted'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
                  </span>
                  <span className="min-w-0 pb-0.5 pt-1">
                    <span className={`block truncate text-sm font-semibold ${current ? 'text-accent-ink' : done ? 'text-ink' : 'text-muted'}`}>
                      {item.label}
                    </span>
                    {/* Pod krokiem tylko podsumowanie wyboru; bez podpowiedzi typu „Wybierz wiadomość” (D-313). Widoczne od xl - przy
                        wąskim lg zostałoby z niego kilka znaków (czytnik i tak dostaje pełny tekst w nazwie przycisku). */}
                    {summary && (
                      <span className="hidden max-w-[16rem] truncate text-xs text-muted xl:block" title={summary}>
                        <bdi>{summary}</bdi>
                      </span>
                    )}
                  </span>
                </>
              );
              return (
                <li
                  key={item.label}
                  aria-current={current ? 'step' : undefined}
                  className="flex min-w-0 flex-1 items-start gap-2 last:flex-none"
                >
                  {clickable ? (
                    <button
                      type="button"
                      onClick={() => goTo(index)}
                      className="flex min-w-0 items-start gap-3 rounded-btn p-2 text-left hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <span className="sr-only">{index < step ? 'Wróć do kroku: ' : 'Przejdź do kroku: '}</span>
                      {content}
                    </button>
                  ) : (
                    <div className="flex min-w-0 items-start gap-3 p-2">{content}</div>
                  )}
                  {/* Linia łącząca kroki: na wysokości kółka do następnego kroku (bez linii za ostatnim). */}
                  {index < STEPS.length - 1 && <span aria-hidden="true" className="mt-[23px] h-px min-w-6 flex-1 bg-border-strong" />}
                </li>
              );
            })}
          </ol>
        </nav>

      {/* 7/5 od xl - przy 1024 px kafelki szablonów w dwóch kolumnach ucinały nazwy; niżej podgląd pod formularzem. */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <Card className="min-w-0 p-0 xl:col-span-7">
          <div className="border-b border-border px-5 py-5 sm:px-8">
            <h2 ref={stepHeadingRef} tabIndex={-1} className={`${CARD_TITLE} focus:outline-none`}>
              <span className="sr-only">
                Krok {step + 1} z {STEPS.length}:{' '}
              </span>
              {STEPS[step].title}
            </h2>
          </div>
          <div className="p-5 sm:p-8">

          {step === 0 && (
            <div className="space-y-5">
              <div>
                <label htmlFor="campaign-name" className={FIELD_LABEL}>
                  Nazwa kampanii
                </label>
                <input
                  ref={nameRef}
                  id="campaign-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={120}
                  autoComplete="off"
                  placeholder="np. Test phishingu Q4 – Zarząd"
                  aria-invalid={attempted && !nameValid}
                  aria-describedby={attempted && !nameValid ? 'campaign-name-error' : undefined}
                  className={FIELD}
                />
                {attempted && !nameValid && (
                  <p id="campaign-name-error" className="mt-1 text-sm font-semibold text-danger">
                    Podaj nazwę kampanii (co najmniej 2 znaki).
                  </p>
                )}
              </div>
              {/* min-w-0: fieldset ma domyślnie min-width: min-content - długa nazwa szablonu rozpychałaby układ. Siatka 2 kolumn od sm
                  (D-314): kafelki z radiem i tagiem Globalny/Własny; zaznaczony - ramka akcentu na neutralnym tle. */}
              <fieldset className="grid min-w-0 gap-2 sm:grid-cols-2" aria-describedby={attempted && !template ? 'campaign-template-error' : undefined}>
                <legend className={`mb-2 ${FIELD_LABEL}`}>Szablon wiadomości</legend>
                {templates.length === 0 && (
                  // Bez szablonów kreator nie ruszy - wskazujemy, gdzie je dodać (B-190), zamiast pustej listy.
                  <p className="text-sm text-muted sm:col-span-2">
                    Nie ma jeszcze żadnego szablonu.{' '}
                    <Link href="/dashboard/phishing/templates" className="font-semibold text-accent-ink underline">
                      Przejdź do szablonów
                    </Link>
                  </p>
                )}
                {attempted && !template && templates.length > 0 && (
                  <p id="campaign-template-error" className="text-sm font-semibold text-danger sm:col-span-2">
                    Wybierz szablon wiadomości.
                  </p>
                )}
                {templates.map((item, index) => (
                  // Cały wiersz to etykieta radia (klik w dowolne miejsce), strzałki przełączają w obrębie grupy `name="template"`.
                  // Karta wyboru (D-336): radio, nazwa, temat i tag pod spodem; zaznaczona - fioletowa ramka (bez tła `accent-soft`:
                  // przezroczysty wariant łamie kontrast w ciemnym motywie - theme-contrast.test, a pełny zlałby się z tagiem „Własny”).
                  <label
                    key={item.id}
                    className="flex min-w-0 cursor-pointer items-start gap-3 rounded-card border border-border px-4 py-3.5 text-sm hover:bg-hover has-[:checked]:border-accent has-[:checked]:ring-1 has-[:checked]:ring-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent"
                  >
                    <input
                      ref={index === 0 ? firstTemplateRef : undefined}
                      type="radio"
                      name="template"
                      checked={templateId === item.id}
                      onChange={() => setTemplateId(item.id)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-accent-solid focus:outline-none"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold" title={untrustedText(item.name)}>
                        <bdi>{untrustedText(item.name)}</bdi>
                      </span>
                      <span className="mt-0.5 block truncate text-[13px] text-muted">
                        <span className="sr-only">Temat: </span>
                        <bdi>{untrustedText(item.subject)}</bdi>
                      </span>
                      {/* Tag jak na liście szablonów (TypePill): globalny neutralny, własny w tonie akcentu. */}
                      <span className="mt-2 block">
                        {item.scope === 'GLOBAL' ? <Pill tone="off">Globalny</Pill> : <Pill tone="acc">Własny</Pill>}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <fieldset className="space-y-2">
                <legend className={`mb-1 ${FIELD_LABEL}`}>Kto dostanie wiadomość</legend>
                {(
                  [
                    ['ALL', 'Wszyscy aktywni pracownicy organizacji'],
                    ['DEPARTMENTS', 'Wybrane działy'],
                    ['USERS', 'Wskazane osoby'],
                  ] as [AudienceType, string][]
                ).map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2 text-sm">
                    <input type="radio" name="audience" checked={audienceType === value} onChange={() => setAudienceType(value)} />
                    {label}
                  </label>
                ))}
              </fieldset>

              {audienceType === 'DEPARTMENTS' && (
                <fieldset className="grid min-w-0 gap-2 sm:grid-cols-2">
                  <legend className="sr-only">Działy</legend>
                  {departments.length === 0 && <p className="text-sm text-muted">Brak działów w organizacji.</p>}
                  {departments.map((department) => (
                    <label key={department.id} className="flex min-w-0 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={departmentIds.includes(department.id)}
                        onChange={(event) =>
                          setDepartmentIds((ids) => (event.target.checked ? [...ids, department.id] : ids.filter((id) => id !== department.id)))
                        }
                      />
                      <span className="truncate" title={untrustedText(department.name)}>
                        <bdi>{untrustedText(department.name)}</bdi>
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}

              {audienceType === 'USERS' && (
                <div className="space-y-2">
                  <SearchInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Szukaj pracownika (min. 2 znaki)" aria-label="Szukaj pracownika" />
                  <ul className="space-y-1 text-sm">
                    {found
                      .filter((user) => !selectedUsers.some((selected) => selected.id === user.id))
                      .map((user) => (
                        <li key={user.id}>
                          <button
                            type="button"
                            className="text-accent-ink hover:underline"
                            onClick={() => {
                              setDirty(true);
                              setSelectedUsers((users) => [...users, user]);
                            }}
                          >
                            Dodaj: <bdi>{userLabel(user)}</bdi>
                          </button>
                        </li>
                      ))}
                  </ul>
                  {selectedUsers.length > 0 && (
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wide text-muted">Wybrane ({selectedUsers.length})</div>
                      <ul className="mt-1 flex flex-wrap gap-2 text-sm">
                        {selectedUsers.map((user) => (
                          <li key={user.id} className="flex min-w-0 max-w-full items-center gap-1 rounded-full bg-accent-soft py-1 pl-3 pr-2 text-accent-ink">
                            {/* Obcinana jest sama nazwa - przycisk usuwania zawsze widoczny. */}
                            <span className="truncate" title={userLabel(user)}>
                              <bdi>{userLabel(user)}</bdi>
                            </span>
                            <button
                              type="button"
                              className="shrink-0 rounded-full px-1"
                              aria-label={`Usuń ${user.email}`}
                              onClick={() => setSelectedUsers((users) => users.filter((item) => item.id !== user.id))}
                            >
                              ×
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {difficultyLine && (
                <p className="rounded-btn border border-border bg-raised px-3 py-2 text-sm" data-testid="difficulty-hint">
                  {difficultyLine}{' '}
                  <span className="text-muted">
                    To podpowiedź do wyboru szablonu (krok 1) - ustawisz ją w karcie „Działy” na dashboardzie; kampania jej nie zapisuje.
                  </span>
                </p>
              )}

              <p className="text-sm" aria-live="polite">
                {countError ? (
                  <span className="text-danger">{countError}</span>
                ) : !audienceReady ? (
                  // Komunikat zależny od wyboru, nie ogólne „Wybierz odbiorców.” wyglądające jak błąd przy „Wszyscy” (B-190).
                  <span className={attempted ? 'font-semibold text-danger' : 'text-muted'}>
                    {audienceType === 'DEPARTMENTS' ? 'Zaznacz co najmniej jeden dział.' : 'Dodaj co najmniej jedną osobę.'}
                  </span>
                ) : counting || count === null ? (
                  <span className="text-muted">Liczenie odbiorców…</span>
                ) : (
                  `Odbiorców: ${count}`
                )}
                {count === 0 && !counting && <span className="text-danger"> - brak aktywnych pracowników w wybranym gronie.</span>}
              </p>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <p className="text-sm text-muted">
                Każdy odbiorca dostanie wiadomość w losowym momencie w tym oknie (okno: od 10 minut do 30 dni). Godziny w strefie organizacji: {timeZone}.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={FIELD_LABEL}>
                  Początek okna
                  <input type="datetime-local" value={windowStart} onChange={(event) => { setWindowChosen(true); setWindowStart(event.target.value); }} className={FIELD} />
                </label>
                <label className={FIELD_LABEL}>
                  Koniec okna
                  <input type="datetime-local" value={windowEnd} onChange={(event) => { setWindowChosen(true); setWindowEnd(event.target.value); }} className={FIELD} />
                </label>
              </div>
              {!windowValid && <p className="text-sm text-danger">Okno musi trwać od 10 minut do 30 dni i kończyć się w przyszłości.</p>}
            </div>
          )}

          {step === 3 && template && (
            <div className="rounded-card border border-warning bg-warning-soft p-4 text-sm">
              <p className="font-bold">Zanim uruchomisz kampanię, sprawdź:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>
                  Kampania <strong className="break-words">{untrustedText(name)}</strong>, szablon <strong className="break-words">{untrustedText(template.name)}</strong>.
                </li>
                <li>
                  {/* Odmiana z czasownikiem: 1 osoba dostanie, 2-4 osoby dostaną, 5+ osób dostanie (B-190). */}
                  {count === null ? (
                    'Liczenie odbiorców…'
                  ) : (
                    <>
                      Wiadomość {plural(count, 'dostanie', 'dostaną', 'dostanie')} <strong>{count}</strong> {plural(count, 'osoba', 'osoby', 'osób')}.
                    </>
                  )}
                </li>
                <li>
                  Wysyłka w oknie: <strong>{formatDateTime(startDate.toISOString(), timeZone)}</strong> - <strong>{formatDateTime(endDate.toISOString(), timeZone)}</strong>, w losowych momentach.
                </li>
                <li>
                  Nadawca: <strong className="break-all">{template.senderAddress ?? template.senderLocalPart}</strong>
                  {config.landingHost ? <>, link prowadzi na stronę <strong>{config.landingHost}</strong>.</> : '.'}
                </li>
                <li>Kampanię można anulować (niewysłane wiadomości nie zostaną wysłane), ale wysłanych wiadomości nie da się cofnąć.</li>
              </ul>
              <label className="mt-3 flex items-start gap-2 font-semibold">
                <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} className="mt-1" />
                Rozumiem i uruchamiam kampanię symulacji phishingowej dla wskazanych osób.
              </label>
            </div>
          )}

          </div>
          {/* Przyciski kroku w stopce karty formularza (D-314, decyzja właściciela 2026-12-12; stopka D-336): przed ramkami podglądu
              w kolejności Tab, poza regionem uzupełniającym. Wstecz neutralny, krok dalej / uruchomienie - jedyny pełny fiolet. Na
              telefonie po równo na całą szerokość. */}
          {/* Wynik „Zapisz szkic” (D-357) nad przyciskami; region zawsze w DOM, żeby czytnik ogłosił zmianę. */}
          <p
            role="status"
            aria-live="polite"
            className={draftNotice ? `mx-5 mb-4 rounded-btn px-3 py-2 text-sm font-semibold sm:mx-8 ${draftNotice.kind === 'ok' ? 'bg-success-soft text-success-ink' : 'bg-danger-soft text-danger-ink'}` : 'sr-only'}
          >
            {draftNotice?.text ?? ''}
          </p>
          <div className="flex flex-wrap justify-end gap-3 border-t border-border px-5 py-4 sm:px-8 [&>*]:flex-1 sm:[&>*]:flex-none" data-testid="wizard-actions">
            {/* Po lewej, z dala od głównej akcji kroku; na telefonie w pierwszym rzędzie na całą szerokość. */}
            <Button variant="ghost" size="lg" onClick={() => void saveDraft()} disabled={savingDraft || submitting} className="max-sm:basis-full sm:mr-auto">
              {savingDraft ? 'Zapisywanie…' : 'Zapisz szkic'}
            </Button>
            {step > 0 && (
              <Button variant="secondary" size="lg" onClick={goBack} disabled={submitting}>
                Wstecz
              </Button>
            )}
            {step < STEPS.length - 1 ? (
              <Button size="lg" onClick={goNext}>
                Dalej: {STEPS[step + 1].next}
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </Button>
            ) : (
              <Button size="lg" onClick={launch} disabled={!acknowledged || !config.configured || submitting || count === 0 || count === null}>
                {submitting ? 'Uruchamianie…' : 'Uruchom kampanię'}
              </Button>
            )}
          </div>
        </Card>

        <aside aria-labelledby="wizard-preview-heading" className="min-w-0 xl:sticky xl:top-6 xl:col-span-5 xl:max-h-[calc(100dvh-3rem)] xl:overflow-y-auto xl:rounded-card">
          <Card className="p-0">
            {/* Kreska pod nagłówkiem tylko nad treścią (zwinięty podgląd na telefonie - bez podwójnej linii). */}
            <div className={`flex items-center justify-between gap-3 px-5 py-5 sm:px-7 lg:border-b lg:border-border ${previewOpen ? 'border-b border-border' : ''}`}>
              <div className="flex min-w-0 items-center gap-3">
                <Eye aria-hidden="true" className="hidden h-6 w-6 shrink-0 text-muted sm:block" strokeWidth={1.75} />
                <div className="min-w-0">
                  <h2 id="wizard-preview-heading" className="text-lg font-semibold leading-tight tracking-[-0.01em]">
                    Tak zobaczy to pracownik
                  </h2>
                  <p className="text-sm text-muted">Podgląd wiadomości e-mail</p>
                </div>
              </div>
              {/* Telefon i tablet: podgląd zwinięty (długi mail odsuwałby przyciski kroku). */}
              <button
                type="button"
                aria-expanded={previewOpen}
                aria-controls="wizard-preview"
                onClick={() => setPreviewOpen((open) => !open)}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-btn px-2 py-1 text-sm font-semibold text-accent-ink hover:bg-hover lg:hidden"
              >
                {previewOpen ? 'Ukryj podgląd' : 'Pokaż podgląd'}
                <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${previewOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>
            <div id="wizard-preview" className={`p-5 sm:p-7 ${previewOpen ? '' : 'hidden'} lg:block`}>
              {template ? <TemplatePreview template={template} /> : <PreviewPlaceholder>Wybierz szablon, żeby zobaczyć podgląd.</PreviewPlaceholder>}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function PreviewPlaceholder({ children }: { children: ReactNode }) {
  return <p className="rounded-card border border-dashed border-border-strong px-4 py-10 text-center text-sm text-muted">{children}</p>;
}

// Nagłówek maila jako tekst (React escapuje), treść i lekcja w iframe sandbox="" bez skryptów - jak na stronie szablonu.
function TemplatePreview({ template }: { template: PhishingTemplate }) {
  const senderName = untrustedText(template.senderName);
  return (
    <div className="space-y-4">
      <div className="rounded-card bg-mail p-4 text-mail-ink">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mail-avatar text-sm font-bold text-mail-avatar-ink">
            {senderName.charAt(0).toUpperCase() || '?'}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold">
              <span className="sr-only">Nadawca: </span>
              <bdi>{senderName}</bdi>
            </span>
            <span className="block truncate text-xs text-mail-muted" title={template.senderAddress ?? undefined}>
              {template.senderAddress ?? template.senderLocalPart}
            </span>
          </span>
        </div>
        <p className="mt-3 break-words border-b border-mail-ink/10 pb-3 text-sm leading-snug">
          <span className="font-normal text-mail-muted">Temat: </span>
          <bdi className="font-bold">{untrustedText(template.subject)}</bdi>
        </p>
        <iframe title="Podgląd wiadomości" sandbox="" srcDoc={frameDocument(template.bodyHtml)} className="mt-3 h-72 w-full bg-transparent" />
      </div>
      <div>
        <h3 className="text-sm font-bold">Po kliknięciu linku pracownik zobaczy lekcję</h3>
        <div className="mt-2 rounded-card bg-mail p-4">
          <iframe title="Podgląd lekcji" sandbox="" srcDoc={frameDocument(template.lessonHtml)} className="h-40 w-full bg-transparent" />
        </div>
      </div>
    </div>
  );
}
