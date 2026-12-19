'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Eye, FileText, Plus, Sparkles } from '@/components/icons';
import Button, { buttonClasses } from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { SearchInput, SelectField } from '@/components/ui/Fields';
import { Pagination } from '@/components/ui/ListControls';
import { TableFooter, rangeLabel } from '@/components/ui/Table';
import { downloadCsv, toCsv } from '@/lib/csv';
import { zonedDayKey } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import PageHeader from '@/components/ui/PageHeader';
import Pill, { type PillTone } from '@/components/ui/Pill';
import { RowList, RowMenu, type RowColumn } from '@/components/ui/RowList';
import Tabs from '@/components/ui/Tabs';
import TemplateStats from './TemplateStats';
import type { PhishingTemplate, TemplateDifficulty, TemplateGeneratorStatus } from '@/lib/phishing-types';
import { untrustedText } from '@/lib/untrusted-text';
import {
  DIFFICULTY_LABELS,
  EMPTY_TEMPLATES_STATE,
  MAX_QUERY_LENGTH,
  NO_CATEGORY,
  NO_CATEGORY_LABEL,
  TEMPLATES_PAGE_SIZE,
  TEMPLATES_SUBTITLE,
  TEMPLATE_DIFFICULTIES,
  filterTemplates,
  knownCategory,
  parseTemplatesState,
  templateCategories,
  templatesSearch,
  type TemplatesState,
  type TemplateType,
} from './templates-url';

const TYPE_LABELS: Record<TemplateType, string> = { GLOBAL: 'Globalne', ORGANIZATION: 'Własne' };
/** Zakładka „Wszystkie” w `Tabs` (klucz musi być tekstem; w adresie brak `?typ=`). */
const ALL = 'all' as const;
const SEARCH_ID = 'template-search';
/** Kolory trudności jak na makiecie (trudny czerwień, średni pomarańcz, łatwy zieleń) - jasne pigułki, biały tekst tylko na fiolecie (D-290). */
const DIFFICULTY_TONES: Record<TemplateDifficulty, PillTone> = { EASY: 'ok', MEDIUM: 'warn', HARD: 'danger' };

/** Adres kreatora z wybranym szablonem („Użyj”, D-295). */
export const wizardHrefFor = (id: string) => `/dashboard/phishing/campaigns/new?szablon=${encodeURIComponent(id)}`;

const typeLabel = (template: PhishingTemplate) => (template.scope === 'ORGANIZATION' ? 'Własny' : 'Globalny');
const usedLabel = (count: number) => `${count} ${plural(count, 'raz', 'razy', 'razy')}`;
const senderAddress = (template: PhishingTemplate) => untrustedText(template.senderAddress ?? `${template.senderLocalPart}@(domena nieskonfigurowana)`);

/** CSV zaznaczonych szablonów (D-354): to, co widać na liście - bez treści maila i lekcji. */
export function templatesCsv(templates: readonly PhishingTemplate[]): string {
  return toCsv(
    ['Nazwa', 'Kategoria', 'Typ', 'Trudność', 'Nazwa nadawcy', 'Adres nadawcy', 'Temat', 'Użyto w kampaniach'],
    templates.map((template) => [
      untrustedText(template.name),
      template.category ? untrustedText(template.category) : '',
      typeLabel(template),
      template.difficulty ? DIFFICULTY_LABELS[template.difficulty] : '',
      untrustedText(template.senderName),
      senderAddress(template),
      untrustedText(template.subject),
      template.usedCount ?? 0,
    ]),
  );
}

/**
 * Szablony symulacji (D-295; wygląd D-311, układ D-334, makieta z 2026-12-16 D-354): nagłówek z „Nowy szablon” i „Szablon ze zrzutu
 * maila (AI)” (gdy generator jest włączony), cztery karty z liczbami, w ramce listy zakładki typu z licznikami, filtry kategorii
 * i trudności oraz szukanie po nazwie i temacie; lista `RowList` z polami wyboru (CSV zaznaczonych) i kolumnami Nazwa i kategoria, Typ,
 * Trudność, Nadawca, Temat, Użyto; akcje: „Podgląd”, „Użyj” i pod „•••” Podgląd oraz Klonuj (globalny) albo Edytuj (własny). Stan
 * w adresie. Nazwy, nadawcy i tematy to dane użytkownika - wyłącznie tekst (`untrustedText`), obcinane; HTML szablonu nigdy nie jest tu
 * renderowany (pełny podgląd zostaje w izolowanym sandboksie na stronie szablonu).
 */
export default function TemplatesGallery({
  templates,
  generator,
  loadError = false,
  timezone,
}: {
  templates: PhishingTemplate[];
  /** Status generatora ze zrzutu; null = wyłączony albo niedostępny (bez przycisku). */
  generator: TemplateGeneratorStatus | null;
  /** Lista nie przyszła z API - nagłówek zostaje, w miejscu listy komunikat. */
  loadError?: boolean;
  /** Strefa organizacji - data w nazwie pliku CSV. */
  timezone?: string;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? '/dashboard/phishing/templates';
  const params = useSearchParams();
  const state = useMemo(() => parseTemplatesState(params), [params]);
  const [query, setQuery] = useState(state.query);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  // Wstecz/dalej w przeglądarce zmienia adres - pole szukania idzie za nim.
  // Adres trzyma frazę przyciętą - spacji na końcu wpisywanej frazy („faktura ”) nie nadpisujemy.
  useEffect(() => setQuery((current) => (current.trim() === state.query ? current : state.query)), [state.query]);

  /** Stan żyje w adresie; natywne pushState/replaceState (Next 14.2 synchronizuje useSearchParams, jak w D-291..D-293). */
  function navigate(next: TemplatesState, replace = false) {
    // Zaznaczenie dotyczy tego, co widać - po zmianie filtra, frazy albo strony zaczyna się od nowa.
    setSelected(new Set());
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
  const categories = useMemo(() => templateCategories(templates), [templates]);
  const category = knownCategory(templates, state.category);
  const shown = useMemo(() => filterTemplates(templates, state), [templates, state]);
  const filtered = state.type !== null || category !== null || state.difficulty !== null || state.query.trim() !== '';
  const pages = Math.max(1, Math.ceil(shown.length / TEMPLATES_PAGE_SIZE));
  const page = Math.min(state.page, pages);
  const visible = shown.slice((page - 1) * TEMPLATES_PAGE_SIZE, page * TEMPLATES_PAGE_SIZE);
  const marked = visible.filter((template) => selected.has(template.id));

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

  // Typ, Trudność i Temat od `xl`, Nadawca od 1360 px, Użyto od 1680 px (obok przycisków zjadałyby kolumnę nazwy); węziej ich treść
  // jest w komórce głównej. Własne klasy zamiast `hideOnPhone` (ten chowa tylko poniżej `md`).
  const columns: RowColumn<PhishingTemplate>[] = [
    { key: 'name', header: 'Nazwa i kategoria', cell: (template) => <TemplateName template={template} /> },
    {
      key: 'type',
      header: 'Typ',
      className: 'hidden xl:table-cell xl:w-[116px]',
      cell: (template) => <TypePill template={template} />,
    },
    {
      key: 'difficulty',
      header: 'Trudność',
      className: 'hidden xl:table-cell xl:w-[108px]',
      cell: (template) => <DifficultyPill difficulty={template.difficulty ?? null} />,
    },
    {
      key: 'sender',
      header: 'Nadawca (symulowany)',
      wideOnly: true,
      className: 'w-[16%] 2xl:w-[19%]',
      cell: (template) => <Sender template={template} />,
    },
    {
      key: 'subject',
      header: 'Temat wiadomości',
      className: 'hidden xl:table-cell xl:w-[22%] 2xl:w-[24%]',
      cell: (template) => {
        const subject = untrustedText(template.subject);
        return (
          <span title={subject} className="line-clamp-2 [overflow-wrap:anywhere]">
            <bdi>{subject}</bdi>
          </span>
        );
      },
    },
    {
      key: 'used',
      header: 'Użyto',
      extraWideOnly: true,
      className: 'w-[96px] whitespace-nowrap',
      cellClassName: 'tabular-nums',
      cell: (template) => usedLabel(template.usedCount ?? 0),
    },
  ];

  const generatorExhausted = generator !== null && generator.remaining <= 0;

  // Pasek nad listą w jej ramce (D-314, układ D-334, filtry D-354): zakładki typu z licznikami po lewej, kategoria, trudność i szukanie
  // po prawej - jeden pasek dla wszystkich zakładek (przełączenie nie montuje go od nowa).
  const toolbar = (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border px-4 sm:px-5">
      <Tabs
        label="Rodzaj szablonu"
        inline
        value={state.type ?? ALL}
        onChange={(key) => navigate({ ...state, type: key === ALL ? null : key, page: 1 })}
        items={[
          { key: ALL, label: 'Wszystkie', count: counts.all },
          { key: 'GLOBAL', label: TYPE_LABELS.GLOBAL, count: counts.GLOBAL },
          { key: 'ORGANIZATION', label: TYPE_LABELS.ORGANIZATION, count: counts.ORGANIZATION },
        ]}
      />
      <div className="flex w-full flex-wrap items-center gap-2.5 pb-3 pt-1 lg:w-auto lg:pt-3 [&>*]:w-full sm:[&>*]:w-auto">
        <SelectField
          aria-label="Filtruj szablony po kategorii"
          className="sm:max-w-[240px]"
          value={category ?? ''}
          onChange={(event) => navigate({ ...state, category: event.target.value || null, page: 1 })}
        >
          <option value="">Kategoria: Wszystkie</option>
          {categories.names.map((name) => (
            <option key={name} value={name}>
              {untrustedText(name)}
            </option>
          ))}
          {categories.hasUncategorized && <option value={NO_CATEGORY}>{NO_CATEGORY_LABEL}</option>}
        </SelectField>
        <SelectField
          aria-label="Filtruj szablony po trudności"
          value={state.difficulty ?? ''}
          onChange={(event) => navigate({ ...state, difficulty: (event.target.value || null) as TemplateDifficulty | null, page: 1 })}
        >
          <option value="">Trudność: Wszystkie</option>
          {TEMPLATE_DIFFICULTIES.map((difficulty) => (
            <option key={difficulty} value={difficulty}>
              {DIFFICULTY_LABELS[difficulty]}
            </option>
          ))}
        </SelectField>
        <form role="search" className="sm:!w-60 2xl:!w-80" onSubmit={(event) => event.preventDefault()}>
          <label htmlFor={SEARCH_ID} className="sr-only">
            Szukaj szablonu po nazwie albo temacie
          </label>
          <SearchInput
            id={SEARCH_ID}
            value={query}
            maxLength={MAX_QUERY_LENGTH}
            placeholder="Szukaj szablonu…"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setQuery(event.target.value);
              // Każdy znak zastępuje wpis historii (nie zaśmieca „wstecz”), wynik od pierwszej strony.
              navigate({ ...state, query: event.target.value, page: 1 }, true);
            }}
          />
        </form>
      </div>
    </div>
  );

  return (
    <div className="[--r-card:12px]">
      <PageHeader
        large
        title="Szablony symulacji"
        subtitle={TEMPLATES_SUBTITLE}
        info={
          <>
            Szablony globalne są tylko do odczytu - sklonuj szablon, żeby zmienić temat, treść i nadawcę. Adres nadawcy kończy się domeną
            symulacji Twojej organizacji. Kopia szablonu globalnego zachowuje jego kategorię i trudność; szablon napisany od zera albo ze zrzutu
            maila ich nie ma. „Użyto” liczy kampanie Twojej organizacji, a skuteczność (kliknięcia do dostarczonych wiadomości) - tylko te, których wynik nie jest ukryty z powodu zbyt małej liczby odbiorców.
            {generator
              ? ` Szablon ze zrzutu maila: ${generatorExhausted ? `limit ${generator.limit} generowań w ciągu 24 godzin jest wykorzystany` : `zostało ${generator.remaining} z ${generator.limit} generowań w ciągu 24 godzin`}.`
              : ''}
          </>
        }
        actions={
          <>
            <Link href="/dashboard/phishing/templates/new" className={buttonClasses('secondary')}>
              <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
              Nowy szablon
            </Link>
            {/* Jedyny pełny fiolet na ekranie (D-334); bez włączonego generatora - bez przycisku (nie wymyślamy akcji). */}
            {generator && (
              <Link href="/dashboard/phishing/templates/generate" className={buttonClasses('primary')} data-testid="generator-link">
                <Sparkles size={18} aria-hidden="true" />
                Szablon ze zrzutu maila (AI)
              </Link>
            )}
          </>
        }
      />

      {/* Przy błędzie API liczby są nieznane („–”), nie zerowe. */}
      <TemplateStats templates={loadError ? null : templates} />

      <p aria-live="polite" className="sr-only">
        {filtered ? `Pasujących szablonów: ${shown.length}` : `Wszystkich szablonów: ${shown.length}`}
      </p>

      {/* Klonowanie startuje z menu „•••”, które zamyka się od razu - stan widać i słychać tutaj. */}
      <p role="status" className={busyId ? 'mb-4 text-sm font-semibold text-muted' : 'sr-only'}>
        {busyId ? 'Klonowanie szablonu…' : ''}
      </p>

      {error && (
        <p role="alert" className="mb-4 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink">
          {error}
        </p>
      )}

      {loadError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-danger-soft px-4 py-3 text-sm font-semibold text-danger-ink">
          <span>Nie udało się załadować szablonów. Spróbuj ponownie za chwilę.</span>
          <a href="/dashboard/phishing/templates" className={buttonClasses('secondary', 'sm')}>
            Spróbuj ponownie
          </a>
        </div>
      ) : (
        <RowList
          label="Szablony symulacji"
          columns={columns}
          rows={visible}
          rowKey={(template) => template.id}
          rowTestId="template-row"
          selection={{ selected, onChange: setSelected, rowLabel: (template) => untrustedText(template.name) }}
          // Pasek szukania zostaje nad pustym wynikiem (frazę da się poprawić) - w tej samej ramce, więc pole nie traci fokusu.
          toolbar={
            templates.length > 0 ? (
              <>
                {toolbar}
                {marked.length > 0 && (
                  <div role="group" aria-label="Zaznaczone szablony" className="flex flex-wrap items-center gap-2.5 border-b border-border bg-raised px-4 py-3 sm:px-5">
                    <p className="mr-auto text-sm font-semibold tabular-nums">
                      Zaznaczono: {marked.length} {plural(marked.length, 'szablon', 'szablony', 'szablonów')}
                    </p>
                    <Button variant="secondary" onClick={() => downloadCsv(`szablony-${zonedDayKey(new Date(), timezone)}.csv`, templatesCsv(marked))}>
                      Pobierz CSV
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setSelected(new Set());
                        document.getElementById(SEARCH_ID)?.focus();
                      }}
                    >
                      Odznacz
                    </Button>
                  </div>
                )}
              </>
            ) : undefined
          }
          empty={
            <div data-testid="templates-empty">
              {/* Pusty stan wprost pod h1 - nagłówek h2 (axe heading-order). */}
              <EmptyState
                headingLevel={2}
                icon={FileText}
                title={filtered ? 'Brak szablonów pasujących do filtrów' : 'Nie ma jeszcze żadnych szablonów'}
                description={
                  filtered && !(state.type === 'ORGANIZATION' && category === null && state.difficulty === null && !state.query.trim())
                    ? 'Zmień filtr albo frazę.'
                    : generator
                      ? 'Sklonuj szablon globalny albo przygotuj szkic ze zrzutu maila.'
                      : 'Sklonuj szablon globalny i dostosuj go do swojej firmy.'
                }
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={() => navigate(EMPTY_TEMPLATES_STATE)}>
                      Wyczyść filtry
                    </Button>
                  ) : undefined
                }
              />
            </div>
          }
          footer={
            <TableFooter
              summary={rangeLabel(page, TEMPLATES_PAGE_SIZE, visible.length, shown.length, plural(shown.length, 'szablonu', 'szablonów', 'szablonów'))}
              pagination={pages > 1 ? <Pagination page={page} pages={pages} onPage={(next) => navigate({ ...state, page: next })} label="Strony listy szablonów" /> : undefined}
            />
          }
          actionsClassName="w-[132px] sm:w-[148px] [@media(min-width:1680px)]:w-[262px]"
          actionsHeaderClassName="sr-only xl:not-sr-only xl:block xl:px-3 xl:text-left xl:text-[13px] xl:font-medium xl:text-muted"
          actions={(template) => (
            <TemplateActions template={template} busy={busyId === template.id} onClone={() => handleClone(template)} onOpen={(href) => router.push(href)} />
          )}
        />
      )}
    </div>
  );
}

function TypePill({ template }: { template: PhishingTemplate }) {
  return template.scope === 'ORGANIZATION' ? (
    <Pill tone="acc">
      <Sparkles size={12} aria-hidden="true" />
      Własny
    </Pill>
  ) : (
    <Pill tone="off">Globalny</Pill>
  );
}

function DifficultyPill({ difficulty }: { difficulty: TemplateDifficulty | null }) {
  if (!difficulty) {
    return (
      <span className="text-muted">
        <span aria-hidden="true">–</span>
        <span className="sr-only">Trudność nieokreślona</span>
      </span>
    );
  }
  return <Pill tone={DIFFICULTY_TONES[difficulty]}>{DIFFICULTY_LABELS[difficulty]}</Pill>;
}

/** Nadawca jak w skrzynce: nazwa i pod nią pełny adres (domena to zawsze domena symulacji organizacji). */
function Sender({ template }: { template: PhishingTemplate }) {
  const address = senderAddress(template);
  return (
    <div className="min-w-0">
      <p className="truncate">
        <span className="sr-only">Nazwa nadawcy: </span>
        <bdi>{untrustedText(template.senderName)}</bdi>
      </p>
      <p className="truncate text-[13px] text-muted" title={address}>
        <span className="sr-only">Adres nadawcy: </span>
        <bdi>&lt;{address}&gt;</bdi>
      </p>
    </div>
  );
}

/** Komórka główna: nazwa i kategoria; węziej także to, co chowają kolumny (typ, trudność, temat, nadawca, liczba użyć). */
function TemplateName({ template }: { template: PhishingTemplate }) {
  const name = untrustedText(template.name);
  return (
    <div className="min-w-0 py-2.5">
      <p className="line-clamp-2 font-semibold [overflow-wrap:anywhere]" title={name} data-testid="template-name">
        <bdi>{name}</bdi>
      </p>
      <p className="mt-0.5 truncate text-[13px] text-muted">
        <span className="sr-only">Kategoria: </span>
        <bdi>{template.category ? untrustedText(template.category) : NO_CATEGORY_LABEL}</bdi>
      </p>
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 xl:hidden">
        <TypePill template={template} />
        {template.difficulty && (
          <>
            <span className="sr-only">Trudność: </span>
            <DifficultyPill difficulty={template.difficulty} />
          </>
        )}
      </div>
      <p className="mt-1 line-clamp-2 text-[13px] text-muted [overflow-wrap:anywhere] xl:hidden">
        <span className="sr-only">Temat: </span>
        <bdi>{untrustedText(template.subject)}</bdi>
      </p>
      <p className="mt-0.5 text-[13px] text-muted [overflow-wrap:anywhere] [@media(min-width:1680px)]:hidden">
        <span className="[@media(min-width:1360px)]:hidden">
          <span className="sr-only">Nazwa nadawcy: </span>
          <bdi>{untrustedText(template.senderName)}</bdi>
          {' · '}
        </span>
        <span className="tabular-nums">użyto {usedLabel(template.usedCount ?? 0)}</span>
      </p>
    </div>
  );
}

function TemplateActions({
  template,
  busy,
  onClone,
  onOpen,
}: {
  template: PhishingTemplate;
  busy: boolean;
  onClone: () => void;
  onOpen: (href: string) => void;
}) {
  const name = untrustedText(template.name);
  const own = template.scope === 'ORGANIZATION';
  const previewHref = `/dashboard/phishing/templates/${template.id}#podglad`;
  return (
    <div className="flex items-center justify-end gap-1.5 [@media(min-width:1680px)]:justify-between">
      <span className="flex items-center gap-1.5">
        {/* Przycisk podglądu dopiero od 1680 px - węziej zostaje w menu „•••” (nazwa szablonu miałaby za mało miejsca). */}
        <Link href={previewHref} aria-label={`Podgląd: ${name}`} className={`${buttonClasses('secondary', 'sm')} hidden [@media(min-width:1680px)]:inline-flex`}>
          <Eye size={14} aria-hidden="true" />
          Podgląd
        </Link>
        {/* Neutralny przycisk z ramką (D-314) - na liście kilkunastu szablonów fioletowe „Użyj” w każdym wierszu konkurowały ze sobą. */}
        <Link href={wizardHrefFor(template.id)} className={buttonClasses('secondary', 'sm')}>
          Użyj<span className="sr-only"> szablonu {name} w nowej kampanii</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </span>
      <RowMenu
        label={name}
        items={[
          { label: 'Podgląd', onSelect: () => onOpen(previewHref) },
          own
            ? { label: 'Edytuj', onSelect: () => onOpen(`/dashboard/phishing/templates/${template.id}`) }
            : { label: busy ? 'Klonowanie…' : 'Klonuj', onSelect: onClone, disabled: busy },
        ]}
      />
    </div>
  );
}
