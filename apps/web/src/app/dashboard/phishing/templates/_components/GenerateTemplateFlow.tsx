'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, CircleCheck, FileCheck2, ImagePlus, Loader2, ShieldAlert, Sparkles } from '@/components/icons';
import Button, { FOCUS_RING, buttonClasses } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import PageHeader from '@/components/ui/PageHeader';
import { GENERATOR_BREADCRUMBS, GENERATOR_SUBTITLE } from './templates-url';
import { formatDateTime } from '@/lib/datetime';
import type { PhishingTemplate, TemplateDraft, TemplateGeneratorStatus } from '@/lib/phishing-types';
import { untrustedText } from '@/lib/untrusted-text';
import TemplateEditor from './TemplateEditor';

// Ten sam limit co w BFF i apps/api - za duży plik nie wychodzi z przeglądarki.
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
// Zerwane połączenie mogło zużyć miejsce w limicie (D-284) - licznik na stronie może być nieaktualny.
const CONNECTION_LOST =
  'Nie udało się połączyć z serwerem. Spróbuj ponownie później; odśwież stronę, aby zobaczyć aktualny limit generowań.';
const GALLERY_GLOBAL = '/dashboard/phishing/templates?typ=globalne';
const FLOW_STEPS = ['Wgraj zrzut', 'Sprawdź szkic', 'Zapisz szablon'] as const;

/** Szkic z generatora jako „szablon” dla edytora w trybie create (bez id - jeszcze niezapisany). */
export function draftAsTemplate(draft: TemplateDraft, senderDomain: string | null): PhishingTemplate {
  return {
    id: '',
    scope: 'ORGANIZATION',
    key: null,
    ...draft,
    // Miniatura galerii liczy serwer po zapisie; edytor jej nie używa.
    bodyPreview: '',
    senderAddress: senderDomain ? `${draft.senderLocalPart}@${senderDomain}` : null,
    sourceTemplateId: null,
    updatedAt: '',
  };
}

function limitText(remaining: number, limit: number, resetsAt: string | null): string {
  if (remaining > 0) {
    return `Pozostało ${remaining} z ${limit} generowań w ciągu 24 godzin (limit organizacji).`;
  }
  return resetsAt
    ? `Wykorzystano limit ${limit} generowań w ciągu 24 godzin. Kolejne będzie możliwe ${formatDateTime(resetsAt)}.`
    : `Wykorzystano limit ${limit} generowań w ciągu 24 godzin.`;
}

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`;
}

/** Błąd z następnym krokiem (D-297): komunikat + co zrobić dalej (link do galerii, gdy generator nic więcej nie da). */
type FlowError = { text: string; next?: string; galleryLink?: boolean };

/**
 * Pasek kroków przepływu (D-314, makieta „szablon ze zrzutu”): poziomo w karcie z ramką, kroki połączone cienką linią. Fiolet tylko na
 * bieżącym kroku; wcześniejsze neutralne z ptaszkiem, późniejsze wyciszone. Na telefonie bez linii (kroki zawijają się).
 */
function FlowSteps({ current }: { current: number }) {
  return (
    <ol aria-label="Kroki" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-border bg-surface px-4 py-3 text-sm shadow-card sm:flex-nowrap sm:px-6 sm:py-4">
      {FLOW_STEPS.map((label, index) => (
        <li key={label} aria-current={index === current ? 'step' : undefined} className="flex min-w-0 items-center gap-2.5 sm:flex-1 sm:last:flex-none">
          <span
            aria-hidden="true"
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums ${
              index === current ? 'border-accent-solid bg-accent-solid text-white' : index < current ? 'border-border-strong bg-raised text-ink' : 'border-border-strong text-muted'
            }`}
          >
            {index < current ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
          </span>
          <span className={`whitespace-nowrap ${index === current ? 'font-semibold text-accent-ink' : index < current ? 'text-ink' : 'text-muted'}`}>{label}</span>
          {index < FLOW_STEPS.length - 1 && <span aria-hidden="true" className="ml-2 hidden h-px min-w-6 flex-1 bg-border-strong sm:block" />}
        </li>
      ))}
    </ol>
  );
}

const WHAT_YOU_GET: readonly { title: string; detail: string }[] = [
  { title: 'Temat i nadawca', detail: 'odczytane ze zrzutu - adres nadawcy zawsze w naszej domenie symulacji, zmieniasz tylko część przed znakiem @.' },
  { title: 'Treść maila z jednym linkiem śledzącym', detail: 'prowadzi do strony z lekcją, nie do prawdziwej strony z oryginału.' },
  { title: 'Lekcja „po czym poznać”', detail: 'krótka lista sygnałów, które pracownik zobaczy po kliknięciu.' },
  { title: 'Bez danych ze zrzutu', detail: 'adresy stron, e-maile i numery zastępujemy znacznikami w nawiasach kwadratowych.' },
  { title: 'Szkic do poprawienia', detail: 'nic nie zostaje zapisane, dopóki nie klikniesz „Zapisz jako szablon”.' },
];

/** „Co powstanie” (układ D-335 wg makiety): tytuł punktu w pełnym kolorze, opis pod nim wyciszony; zielony ptaszek w kółku. */
function WhatYouGet() {
  return (
    <Card className="p-5 sm:p-7">
      <h2 className="flex items-center gap-2.5 text-lg font-semibold leading-tight tracking-[-0.01em]">
        <Sparkles aria-hidden="true" className="h-5 w-5 text-accent" strokeWidth={1.75} />
        Co powstanie
      </h2>
      <ul className="mt-5 space-y-4 text-sm leading-relaxed">
        {WHAT_YOU_GET.map((item) => (
          <li key={item.title} className="flex gap-3">
            <CircleCheck aria-hidden="true" className="mt-0.5 h-[18px] w-[18px] shrink-0 text-success" strokeWidth={2} />
            <span>
              <strong className="block font-semibold text-ink">{item.title}</strong>
              <span className="block text-muted">{item.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * Nagłówek strony generatora (D-335): ścieżka bez linków pośrednich i „Powrót do szablonów”, który przy trwającym generowaniu albo
 * niezapisanym szkicu najpierw pyta - przejście w aplikacji nie wywołuje `beforeunload`, a szkic (zużyte miejsce w limicie) żyje tylko
 * w pamięci tej strony.
 */
function GeneratorHeader({ busy, hasDraft }: { busy: boolean; hasDraft: boolean }) {
  return (
    <PageHeader
      title="Szablon ze zrzutu maila"
      breadcrumbs={GENERATOR_BREADCRUMBS}
      subtitle={GENERATOR_SUBTITLE}
      actions={
        <Link
          href="/dashboard/phishing/templates"
          className={buttonClasses('secondary')}
          onClick={(event) => {
            const question = busy
              ? 'Generowanie trwa. Po wyjściu wynik przepadnie, a miejsce w limicie zostanie zużyte. Wyjść?'
              : hasDraft
                ? 'Szkic nie jest zapisany i po wyjściu przepadnie. Wyjść?'
                : null;
            if (question && !window.confirm(question)) event.preventDefault();
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Powrót do szablonów
        </Link>
      }
    />
  );
}

/**
 * Generator szkicu szablonu ze zrzutu prawdziwego maila (D-284, układ D-297): wgranie zrzutu z ostrzeżeniem o danych osobowych,
 * potem szkic w zwykłym edytorze (tryb create). Szkic żyje tylko w tej stronie - nic nie jest zapisane do „Zapisz”.
 */
export default function GenerateTemplateFlow({ status, senderDomain }: { status: TemplateGeneratorStatus; senderDomain: string | null }) {
  const [file, setFile] = useState<File | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FlowError | null>(null);
  const [remaining, setRemaining] = useState(status.remaining);
  const [resetsAt, setResetsAt] = useState(status.resetsAt);
  const [draft, setDraft] = useState<TemplateDraft | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // W trakcie generowania (do ok. 80 s) wyjście ze strony gubi wynik, a miejsce w limicie i tak się zużyje.
  useEffect(() => {
    if (!busy) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [busy]);

  function pickFile(selected: File | null) {
    setError(null);
    if (selected && !ACCEPTED_TYPES.includes(selected.type)) {
      setFile(null);
      setError({ text: 'Wybierz zrzut ekranu w formacie PNG, JPEG lub WebP.', next: 'Zrób zrzut ekranu maila (np. Win+Shift+S) i wgraj go ponownie.' });
      return;
    }
    if (selected && selected.size > MAX_UPLOAD_BYTES) {
      setFile(null);
      setError({ text: 'Plik jest za duży (maksymalnie 5 MB).', next: 'Przytnij zrzut do samego maila albo zapisz go jako JPEG.' });
      return;
    }
    setFile(selected);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy || remaining <= 0) return;
    // Upuszczony tekst albo link (bez pliku) nie kasuje już wybranego zrzutu.
    const dropped = event.dataTransfer.files?.[0];
    if (!dropped) return;
    pickFile(dropped);
  }

  async function generate() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      const response = await fetch('/api/phishing/templates/generate', { method: 'POST', body: form });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const text = Array.isArray(data?.message) ? data.message[0] : data?.message;
        if (response.status === 429 && data?.code === 'GENERATION_LIMIT_REACHED') {
          setRemaining(0);
          setResetsAt(typeof data.resetsAt === 'string' ? data.resetsAt : null);
          setError({ text: text ?? 'Limit generowań jest wykorzystany.', next: 'Do tego czasu możesz sklonować i dostosować gotowy szablon.', galleryLink: true });
        } else if (response.status === 429) {
          // Limit żądań na minutę (throttler) - jego komunikat jest techniczny i po angielsku.
          setError({ text: 'Zbyt wiele prób w krótkim czasie.', next: 'Odczekaj minutę i spróbuj ponownie.' });
        } else if (response.status === 422) {
          // Nieudane generowanie też zużywa miejsce w limicie (koszt u dostawcy już poniesiony).
          setRemaining((value) => Math.max(0, value - 1));
          setError({
            text: text ?? 'Nie udało się przygotować szkicu z tego zrzutu.',
            next: 'Wgraj wyraźniejszy zrzut całego maila - z nadawcą, tematem i treścią - albo sklonuj gotowy szablon.',
            galleryLink: true,
          });
        } else if (response.status === 502 || response.status === 504) {
          setError({ text: CONNECTION_LOST });
        } else if (response.status === 503) {
          setError({
            text: text ?? 'Generator jest chwilowo niedostępny.',
            next: 'Spróbuj ponownie za kilka minut - to nie zużywa limitu - albo sklonuj gotowy szablon.',
            galleryLink: true,
          });
        } else {
          setError({ text: text ?? 'Nie udało się przygotować szkicu.', next: 'Spróbuj ponownie później.' });
        }
        return;
      }
      setDraft(data.draft as TemplateDraft);
      setRemaining(typeof data.remaining === 'number' ? data.remaining : remaining - 1);
    } catch {
      setError({ text: CONNECTION_LOST });
    } finally {
      setBusy(false);
    }
  }

  if (draft) {
    return (
      <div className="space-y-5">
        <GeneratorHeader busy={false} hasDraft />
        <FlowSteps current={1} />
        <div role="note" className="flex flex-wrap items-center justify-between gap-3 rounded-btn bg-accent-soft px-4 py-3 text-sm text-accent-ink">
          <span>
            <strong>Szkic ze zrzutu - jeszcze niezapisany.</strong> Sprawdź temat, nadawcę, treść i lekcję. Adresy stron, e-maile i
            numery zostały zastąpione znacznikami w nawiasach kwadratowych. {limitText(remaining, status.limit, resetsAt)}
          </span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              if (window.confirm('Odrzucić ten szkic i wgrać inny zrzut?')) {
                setDraft(null);
                setFile(null);
                setConfirmed(false);
              }
            }}
          >
            Wgraj inny zrzut
          </Button>
        </div>
        <TemplateEditor template={draftAsTemplate(draft, senderDomain)} edits={[]} mode="create" />
      </div>
    );
  }

  const limitReached = remaining <= 0;
  const locked = busy || limitReached;
  return (
    <div className="space-y-5">
      <GeneratorHeader busy={busy} hasDraft={false} />
      <FlowSteps current={0} />
      {/* Makieta D-335: karta zrzutu na 8 z 12 kolumn, „Co powstanie” na 4. */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 p-0 lg:col-span-8">
          <div className="p-5 sm:p-8">
          <h2 className="text-[22px] font-bold leading-tight tracking-[-0.02em]">Zrzut ekranu maila</h2>
          <p className="mt-1 text-sm text-muted">Wgraj zrzut prawdziwego maila phishingowego - z nadawcą, tematem i treścią.</p>

          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (locked) {
                event.dataTransfer.dropEffect = 'none';
                return;
              }
              setDragging(true);
            }}
            onDragLeave={(event) => {
              // Przejście kursora na ikonę/przycisk w środku strefy to też dragleave - bez migania obramowania.
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
            }}
            onDrop={onDrop}
            data-testid="drop-zone"
            // Wyraźna przerywana ramka (D-314) na lekko jaśniejszym tle; przy przeciąganiu - akcent.
            className={`mt-5 flex flex-col items-center gap-3 rounded-card border-2 border-dashed px-4 py-10 text-center transition-colors ${
              dragging ? 'border-accent bg-accent-soft' : 'border-border-strong/70 bg-raised/40'
            }`}
          >
            {/* Bez miniatury pliku: CSP aplikacji nie dopuszcza obrazów blob: (zmiana CSP poza zakresem wyglądu). */}
            <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-raised">
              {file ? (
                <FileCheck2 className="h-7 w-7 text-success" strokeWidth={1.75} />
              ) : (
                <ImagePlus className="h-7 w-7 text-muted" strokeWidth={1.75} />
              )}
            </span>
            {/* Region live: po wyborze w oknie systemowym fokus zostaje na przycisku - czytnik ogłasza wybrany plik. */}
            <div aria-live="polite" id="screenshot-selected" className="max-w-full">
            {file ? (
              <p className="max-w-full text-sm">
                <span className="sr-only">Wybrany plik: </span>
                <span className="block truncate font-semibold" title={untrustedText(file.name)}>
                  <bdi>{untrustedText(file.name)}</bdi>
                </span>
                <span className="text-muted">{formatSize(file.size)}</span>
              </p>
            ) : (
              <p className="text-[15px] font-medium text-ink">Przeciągnij zrzut tutaj albo wybierz plik z dysku.</p>
            )}
            </div>
            {/* Natywny input poza kolejnością Tab - z klawiatury otwiera go przycisk „Wybierz plik” (Enter/Spacja). */}
            <input
              ref={inputRef}
              id="screenshot"
              type="file"
              tabIndex={-1}
              aria-hidden="true"
              accept={ACCEPTED_TYPES.join(',')}
              disabled={locked}
              onChange={(event) => {
                pickFile(event.target.files?.[0] ?? null);
                event.target.value = '';
              }}
              className="sr-only"
            />
            <Button variant="secondary" size="sm" disabled={locked} onClick={() => inputRef.current?.click()} aria-describedby="screenshot-selected screenshot-hint">
              {file ? 'Wybierz inny plik' : 'Wybierz plik'}
            </Button>
            <label id="screenshot-hint" htmlFor="screenshot" className="text-xs text-muted">
              Plik PNG, JPEG lub WebP (do 5 MB)
            </label>
          </div>

          {/* Stonowany bursztyn (D-314): tytuł w kolorze ostrzeżenia, treść w pełnym kolorze tekstu - czytelna w obu motywach. */}
          <div role="note" className="mt-5 flex gap-3 rounded-card border border-warning/40 bg-warning-soft px-4 py-3 text-sm">
            <ShieldAlert aria-hidden="true" className="mt-0.5 h-[18px] w-[18px] shrink-0 text-warning-ink" strokeWidth={2} />
            <p className="text-ink">
              <strong className="block font-semibold text-warning-ink">Zamaż dane osobowe przed wgraniem</strong>{' '}
              Imiona i nazwiska, adresy e-mail, numery telefonów i kont. Obraz trafia do zewnętrznego dostawcy AI (Anthropic, przetwarzanie w
              USA) i nie jest u nas zapisywany.
            </p>
          </div>
          <label className="mt-4 flex items-start gap-2.5 text-sm font-medium text-ink">
            <input
              type="checkbox"
              className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${FOCUS_RING}`}
              checked={confirmed}
              disabled={busy}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>Usunąłem(-am) albo zamazałem(-am) dane osobowe na zrzucie.</span>
          </label>

          {limitReached && !error && (
            <p className="mt-5 text-sm">
              Do tego czasu możesz{' '}
              <Link href={GALLERY_GLOBAL} className="font-semibold text-accent-ink underline">
                sklonować gotowy szablon
              </Link>
              .
            </p>
          )}

          {error && (
            <div role="alert" className="mt-5 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger">
              <p className="font-semibold">{error.text}</p>
              {error.next && (
                <p className="mt-1">
                  {error.next}
                  {error.galleryLink && (
                    <>
                      {' '}
                      <Link href={GALLERY_GLOBAL} className="font-semibold underline">
                        Przejdź do gotowych szablonów
                      </Link>
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          </div>

          {/* Stopka karty (makieta D-335): limit generowań po lewej, „Wygeneruj szkic” po prawej. */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-8">
            {/* Stały region statusu (istnieje przed zmianą treści) - czytniki ogłaszają i „Nie zamykaj tej strony”, i nowy limit. */}
            <div role="status" data-testid="generator-footer-status" className="min-w-0 text-sm text-muted">
              {busy ? (
                <span>To może potrwać do minuty. Nie zamykaj tej strony.</span>
              ) : (
                <p className={limitReached ? 'font-semibold text-danger' : undefined}>{limitText(remaining, status.limit, resetsAt)}</p>
              )}
            </div>
            <Button onClick={generate} disabled={!file || !confirmed || locked}>
              {busy && <Loader2 aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />}
              {busy ? 'Generowanie…' : 'Wygeneruj szkic'}
            </Button>
          </div>
        </Card>

        <aside className="min-w-0 lg:col-span-4">
          <WhatYouGet />
        </aside>
      </div>
    </div>
  );
}
