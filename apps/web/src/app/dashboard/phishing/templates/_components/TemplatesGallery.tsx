'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ImagePlus, Search } from 'lucide-react';
import Button, { buttonClasses } from '@/components/ui/Button';
import type { PhishingTemplate, TemplateGeneratorStatus } from '@/lib/phishing-types';
import { untrustedText } from '@/lib/untrusted-text';
import { filterTemplates, MAX_QUERY_LENGTH, parseTemplatesState, templatesSearch, type TemplatesState, type TemplateType } from './templates-url';

const TYPE_FILTERS: { type: TemplateType | null; label: string }[] = [
  { type: null, label: 'Wszystkie' },
  { type: 'GLOBAL', label: 'Globalne' },
  { type: 'ORGANIZATION', label: 'Własne' },
];

/** Adres kreatora z wybranym szablonem („Użyj”, D-295). */
export const wizardHrefFor = (id: string) => `/dashboard/phishing/campaigns/new?szablon=${encodeURIComponent(id)}`;

/**
 * Galeria szablonów symulacji (D-295, makieta `szablony-galeria`): filtr typu z liczbami, szukanie po nazwie i temacie, stan w adresie
 * (`?typ=&q=`), karty z miniaturą maila. Miniatura to WYŁĄCZNIE tekst z serwera (`bodyPreview`) - HTML szablonu nigdy nie jest tu
 * renderowany; pełny podgląd zostaje w izolowanym sandboksie na stronie szablonu.
 */
export default function TemplatesGallery({
  templates,
  generator,
}: {
  templates: PhishingTemplate[];
  /** Status generatora ze zrzutu; null = wyłączony albo niedostępny (bez karty generatora). */
  generator: TemplateGeneratorStatus | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const state = useMemo(() => parseTemplatesState(params), [params]);
  const [query, setQuery] = useState(state.query);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Wstecz/dalej w przeglądarce zmienia adres - pole szukania idzie za nim.
  useEffect(() => setQuery(state.query), [state.query]);

  /** Stan żyje w adresie; natywne pushState/replaceState (Next 14.2 synchronizuje useSearchParams, jak w D-291..D-293). */
  function navigate(next: TemplatesState, replace = false) {
    const url = `${pathname}${templatesSearch(next)}`;
    if (replace) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
  }

  const counts = useMemo(
    () => ({
      all: templates.length,
      GLOBAL: templates.filter((template) => template.scope === 'GLOBAL').length,
      ORGANIZATION: templates.filter((template) => template.scope === 'ORGANIZATION').length,
    }),
    [templates],
  );
  const shown = useMemo(() => filterTemplates(templates, state), [templates, state]);
  const filtered = state.type !== null || state.query.trim() !== '';
  const showGenerator = generator !== null && state.type !== 'GLOBAL' && state.query.trim() === '';

  async function handleClone(template: PhishingTemplate) {
    setBusyId(template.id);
    setError(null);
    try {
      const response = await fetch(`/api/phishing/templates/${template.id}/clone`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.message ?? 'Nie udało się sklonować szablonu.');
        return;
      }
      router.push(`/dashboard/phishing/templates/${data.id}`);
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Rodzaj szablonu" className="flex flex-wrap gap-2">
          {TYPE_FILTERS.map(({ type, label }) => {
            const active = state.type === type;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={active}
                onClick={() => navigate({ ...state, type })}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active ? 'border-accent-solid bg-accent-solid text-white' : 'border-border-strong text-ink hover:bg-hover'
                }`}
              >
                {label}
                <span className="tabular-nums">{type === null ? counts.all : counts[type]}</span>
              </button>
            );
          })}
        </div>
        <form role="search" className="w-full sm:ml-auto sm:w-72" onSubmit={(event) => event.preventDefault()}>
          <label htmlFor="template-search" className="sr-only">
            Szukaj szablonu po nazwie albo temacie
          </label>
          <div className="flex h-10 items-center gap-2 rounded-btn border border-border-strong bg-field px-3 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
            <Search aria-hidden className="h-4 w-4 shrink-0 text-muted" />
            <input
              id="template-search"
              type="search"
              value={query}
              maxLength={MAX_QUERY_LENGTH}
              placeholder="Szukaj szablonu…"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setQuery(event.target.value);
                // Każdy znak zastępuje wpis historii (nie zaśmieca „wstecz”).
                navigate({ ...state, query: event.target.value }, true);
              }}
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
            />
          </div>
        </form>
      </div>

      <p aria-live="polite" className="sr-only">
        {filtered ? `Pasujących szablonów: ${shown.length}` : `Wszystkich szablonów: ${shown.length}`}
      </p>

      {error && (
        <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      {shown.length === 0 && !showGenerator ? (
        <div className="rounded-card border border-border bg-surface p-8 text-center">
          <p className="font-semibold">{filtered ? 'Brak szablonów pasujących do filtrów.' : 'Nie ma jeszcze żadnych szablonów.'}</p>
          {filtered && (
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => navigate({ type: null, query: '' })}>
              Wyczyść filtry
            </Button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {showGenerator && generator && <GeneratorCard generator={generator} />}
          {shown.map((template) => (
            <TemplateCard key={template.id} template={template} busy={busyId === template.id} onClone={() => handleClone(template)} />
          ))}
        </ul>
      )}
      {shown.length === 0 && showGenerator && filtered && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          <p>Nie masz jeszcze własnych szablonów. Sklonuj szablon globalny albo przygotuj szkic ze zrzutu maila.</p>
          <Button variant="secondary" size="sm" onClick={() => navigate({ type: null, query: '' })}>
            Pokaż wszystkie
          </Button>
        </div>
      )}
    </div>
  );
}

function GeneratorCard({ generator }: { generator: TemplateGeneratorStatus }) {
  const exhausted = generator.remaining <= 0;
  return (
    <li className="flex min-h-[18rem] flex-col items-center justify-center rounded-card border-[1.5px] border-dashed border-border-strong p-6 text-center">
      <ImagePlus aria-hidden className="mb-3 h-8 w-8 text-lilac" />
      <h2 className="text-base font-bold">Szablon ze zrzutu maila</h2>
      <p className="mb-4 mt-1.5 text-sm text-muted">
        {exhausted
          ? `Limit ${generator.limit} generowań w ciągu 24 godzin jest wykorzystany. Na stronie generatora zobaczysz, kiedy zwolni się miejsce.`
          : 'Wgraj zrzut prawdziwego phishingu, a przygotujemy szkic do poprawienia.'}
      </p>
      <Link href="/dashboard/phishing/templates/generate" className={buttonClasses(exhausted ? 'secondary' : 'primary', 'sm')}>
        {exhausted ? 'Sprawdź limit' : 'Wgraj zrzut'}
      </Link>
    </li>
  );
}

function TemplateCard({ template, busy, onClone }: { template: PhishingTemplate; busy: boolean; onClone: () => void }) {
  const name = untrustedText(template.name);
  const senderName = untrustedText(template.senderName);
  const subject = untrustedText(template.subject);
  const own = template.scope === 'ORGANIZATION';
  const fullAddress = template.senderAddress ?? `${template.senderLocalPart}@(domena nieskonfigurowana)`;
  const initial = Array.from(senderName)[0]?.toLocaleUpperCase('pl') ?? '?';
  const action = buttonClasses('secondary', 'sm');

  return (
    <li className="flex min-w-0 flex-col rounded-card border border-border bg-surface p-3">
      {/* Miniatura maila: kartka jasna w obu motywach (kolory `mail-*`, D-295); tylko tekst z serwera. */}
      <div className="relative h-44 overflow-hidden rounded-btn border border-border bg-mail p-3.5 text-mail-ink">
        <div className="mb-2.5 flex items-center gap-2.5">
          <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-mail-avatar text-xs font-bold text-mail-avatar-ink">
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-bold leading-tight">
              <bdi>{senderName}</bdi>
            </p>
            <p className="truncate text-xs text-mail-muted" title={fullAddress}>
              <span className="sr-only">Adres nadawcy: </span>
              {template.senderLocalPart}@domena symulacji
            </p>
          </div>
        </div>
        <p className="mb-1.5 line-clamp-2 break-words text-sm font-bold leading-snug">
          <span className="sr-only">Temat: </span>
          <bdi>{subject}</bdi>
        </p>
        <p className="line-clamp-3 break-words text-xs leading-normal text-mail-muted">
          <span className="sr-only">Początek treści: </span>
          {template.bodyPreview}
        </p>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-mail" />
      </div>

      <h2 className="mx-1 mt-3.5 line-clamp-2 break-words text-[15px] font-bold leading-snug" title={name}>
        <bdi>{name}</bdi>
      </h2>
      <p className="mx-1 mt-1.5">
        <span
          className={`inline-flex h-6 items-center rounded-md px-2 text-xs font-bold ${own ? 'bg-accent-soft text-accent-ink' : 'bg-raised text-ink-2'}`}
        >
          {own ? 'Własny' : 'Globalny'}
        </span>
      </p>

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <Link href={`/dashboard/phishing/templates/${template.id}#podglad`} className={action}>
          Podgląd<span className="sr-only"> szablonu {name}</span>
        </Link>
        {own ? (
          <Link href={`/dashboard/phishing/templates/${template.id}`} className={action}>
            Edytuj<span className="sr-only"> szablon {name}</span>
          </Link>
        ) : (
          <Button size="sm" variant="secondary" onClick={onClone} disabled={busy}>
            {busy ? 'Klonowanie…' : 'Klonuj'}
            <span className="sr-only"> szablon {name}</span>
          </Button>
        )}
        <Link href={wizardHrefFor(template.id)} className={`${buttonClasses('primary', 'sm')} ml-auto`}>
          Użyj<span className="sr-only"> szablonu {name} w nowej kampanii</span>
        </Link>
      </div>
    </li>
  );
}
