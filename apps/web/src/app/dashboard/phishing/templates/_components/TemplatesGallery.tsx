'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { FileText, ImagePlus } from '@/components/icons';
import Button, { buttonClasses } from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { SearchInput } from '@/components/ui/Fields';
import { Pagination } from '@/components/ui/ListControls';
import { TableFooter, rangeLabel } from '@/components/ui/Table';
import { plural } from '@/lib/plural';
import PageHeader from '@/components/ui/PageHeader';
import Pill from '@/components/ui/Pill';
import { RowList, RowMenu, type RowColumn } from '@/components/ui/RowList';
import Tabs from '@/components/ui/Tabs';
import TemplateStats from './TemplateStats';
import type { PhishingTemplate, TemplateGeneratorStatus } from '@/lib/phishing-types';
import { untrustedText } from '@/lib/untrusted-text';
import { filterTemplates, MAX_QUERY_LENGTH, TEMPLATES_BREADCRUMBS, TEMPLATES_PAGE_SIZE, TEMPLATES_SUBTITLE, parseTemplatesState, templatesSearch, type TemplatesState, type TemplateType } from './templates-url';

const TYPE_LABELS: Record<TemplateType, string> = { GLOBAL: 'Globalne', ORGANIZATION: 'Własne' };
/** Zakładka „Wszystkie” w `Tabs` (klucz musi być tekstem; w adresie brak `?typ=`). */
const ALL = 'all' as const;

/** Adres kreatora z wybranym szablonem („Użyj”, D-295). */
export const wizardHrefFor = (id: string) => `/dashboard/phishing/campaigns/new?szablon=${encodeURIComponent(id)}`;

/**
 * Szablony symulacji (D-295; wygląd D-311, układ D-334 wg makiety): nagłówek ze ścieżką i jedynym „Szablon ze zrzutu maila” (gdy generator
 * jest włączony), trzy karty z liczbami, w ramce listy zakładki typu z licznikami i szukanie po nazwie i temacie; lista `RowList` z kolumnami Nazwa, Typ,
 * Nadawca (część przed @), Temat; akcje: „Użyj” i pod „•••” Podgląd oraz Klonuj (globalny) albo Edytuj (własny). Stan w adresie
 * (`?typ=&q=`). Nazwy, nadawcy i tematy to dane użytkownika - wyłącznie tekst (`untrustedText`), obcinane; HTML szablonu nigdy nie jest
 * tu renderowany (pełny podgląd zostaje w izolowanym sandboksie na stronie szablonu).
 */
export default function TemplatesGallery({
  templates,
  generator,
  loadError = false,
}: {
  templates: PhishingTemplate[];
  /** Status generatora ze zrzutu; null = wyłączony albo niedostępny (bez przycisku). */
  generator: TemplateGeneratorStatus | null;
  /** Lista nie przyszła z API - nagłówek zostaje, w miejscu listy komunikat. */
  loadError?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? '/dashboard/phishing/templates';
  const params = useSearchParams();
  const state = useMemo(() => parseTemplatesState(params), [params]);
  const [query, setQuery] = useState(state.query);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Wstecz/dalej w przeglądarce zmienia adres - pole szukania idzie za nim.
  // Adres trzyma frazę przyciętą - spacji na końcu wpisywanej frazy („faktura ”) nie nadpisujemy.
  useEffect(() => setQuery((current) => (current.trim() === state.query ? current : state.query)), [state.query]);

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
  const pages = Math.max(1, Math.ceil(shown.length / TEMPLATES_PAGE_SIZE));
  const page = Math.min(state.page, pages);
  const visible = shown.slice((page - 1) * TEMPLATES_PAGE_SIZE, page * TEMPLATES_PAGE_SIZE);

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

  // Typ, Nadawca i Temat dopiero od `xl` (obok menu przy `md`-`lg` zjadały kolumnę Nazwa do ~90-110 px - przegląd); niżej typ i temat
  // są w komórce głównej (`xl:hidden`). Własne klasy zamiast `hideOnPhone` (ten chowa tylko poniżej `md`).
  const columns: RowColumn<PhishingTemplate>[] = [
    { key: 'name', header: 'Nazwa', cell: (template) => <TemplateName template={template} /> },
    {
      key: 'type',
      header: 'Typ',
      className: 'hidden xl:table-cell xl:w-[112px]',
      cell: (template) => <TypePill template={template} />,
    },
    {
      key: 'sender',
      header: 'Nadawca',
      className: 'hidden xl:table-cell xl:w-[17%]',
      cellClassName: 'truncate',
      cell: (template) => <SenderLocal template={template} />,
    },
    {
      key: 'subject',
      header: 'Temat',
      className: 'hidden xl:table-cell xl:w-[30%]',
      cellClassName: 'truncate',
      cell: (template) => {
        const subject = untrustedText(template.subject);
        return (
          <span title={subject}>
            <bdi>{subject}</bdi>
          </span>
        );
      },
    },
  ];

  const generatorExhausted = generator !== null && generator.remaining <= 0;

  // Pasek nad listą w jej ramce (D-314, układ D-334 wg makiety): zakładki typu z licznikami po lewej, szukanie po nazwie i temacie po
  // prawej - jeden pasek dla wszystkich zakładek (przełączenie nie montuje go od nowa).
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
      <form role="search" className="w-full pb-3 pt-1 sm:w-64 sm:pt-3" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="template-search" className="sr-only">
          Szukaj szablonu po nazwie albo temacie
        </label>
        <SearchInput
          id="template-search"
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
  );

  return (
    <div>
      <PageHeader
        title="Szablony symulacji"
        breadcrumbs={TEMPLATES_BREADCRUMBS}
        subtitle={TEMPLATES_SUBTITLE}
        info={
          <>
            Szablony globalne są tylko do odczytu - sklonuj szablon, żeby zmienić temat, treść i nadawcę. Nadawca na liście to część adresu
            przed @; domena to domena symulacji Twojej organizacji.
            {generator
              ? ` Szablon ze zrzutu maila: ${generatorExhausted ? `limit ${generator.limit} generowań w ciągu 24 godzin jest wykorzystany` : `zostało ${generator.remaining} z ${generator.limit} generowań w ciągu 24 godzin`}.`
              : ''}
          </>
        }
        actions={
          // Jedyny pełny fiolet na ekranie (D-334); bez włączonego generatora - bez przycisku (nie wymyślamy akcji).
          generator && (
            <Link href="/dashboard/phishing/templates/generate" className={buttonClasses('primary')} data-testid="generator-link">
              <ImagePlus size={18} aria-hidden="true" />
              Szablon ze zrzutu maila
            </Link>
          )
        }
      />

      {/* Przy błędzie API liczby są nieznane („–”), nie zerowe. */}
      <TemplateStats counts={loadError ? null : counts} />

      <p aria-live="polite" className="sr-only">
        {filtered ? `Pasujących szablonów: ${shown.length}` : `Wszystkich szablonów: ${shown.length}`}
      </p>

      {/* Klonowanie startuje z menu „•••”, które zamyka się od razu - stan widać i słychać tutaj. */}
      <p role="status" className={busyId ? 'mb-4 text-sm font-semibold text-muted' : 'sr-only'}>
        {busyId ? 'Klonowanie szablonu…' : ''}
      </p>

      {error && (
        <p role="alert" className="mb-4 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      {loadError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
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
          // Pasek szukania zostaje nad pustym wynikiem (frazę da się poprawić) - w tej samej ramce, więc pole nie traci fokusu.
          toolbar={templates.length > 0 ? toolbar : undefined}
          empty={
            <div data-testid="templates-empty">
          {/* Pusty stan wprost pod h1 - nagłówek h2 (axe heading-order). */}
          <EmptyState
            headingLevel={2}
            icon={FileText}
            title={filtered ? 'Brak szablonów pasujących do filtrów' : 'Nie ma jeszcze żadnych szablonów'}
            description={
              filtered && !(state.type === 'ORGANIZATION' && !state.query.trim())
                ? 'Zmień filtr albo frazę.'
                : generator
                  ? 'Sklonuj szablon globalny albo przygotuj szkic ze zrzutu maila.'
                  : 'Sklonuj szablon globalny i dostosuj go do swojej firmy.'
            }
            action={
              filtered ? (
                <Button variant="secondary" size="sm" onClick={() => navigate({ type: null, query: '', page: 1 })}>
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
          actionsClassName="w-[132px] sm:w-[148px]"
          actions={(template) => (
            <TemplateActions template={template} busy={busyId === template.id} onClone={() => handleClone(template)} onOpen={(href) => router.push(href)} />
          )}
        />
      )}
    </div>
  );
}

function TypePill({ template }: { template: PhishingTemplate }) {
  return template.scope === 'ORGANIZATION' ? <Pill tone="acc">Własny</Pill> : <Pill tone="off">Globalny</Pill>;
}

/** Nadawca skrócony do części przed @ (domena to zawsze domena symulacji organizacji); pełny adres w `title`. */
function SenderLocal({ template }: { template: PhishingTemplate }) {
  const fullAddress = untrustedText(template.senderAddress ?? `${template.senderLocalPart}@(domena nieskonfigurowana)`);
  return (
    <span title={fullAddress}>
      <span className="sr-only">Adres nadawcy: </span>
      <bdi>{untrustedText(template.senderLocalPart)}</bdi>
    </span>
  );
}

/** Komórka główna: nazwa i nazwa nadawcy (po jednej linii); poniżej `xl` także typ i temat (ich kolumny są schowane). */
function TemplateName({ template }: { template: PhishingTemplate }) {
  const name = untrustedText(template.name);
  const senderName = untrustedText(template.senderName);
  const subject = untrustedText(template.subject);
  return (
    <div className="min-w-0 py-2">
      <p className="truncate font-semibold" title={name} data-testid="template-name">
        <bdi>{name}</bdi>
      </p>
      <p className="truncate text-[13px] text-muted">
        <span className="sr-only">Nazwa nadawcy: </span>
        <bdi>{senderName}</bdi>
      </p>
      <div className="mt-1 flex min-w-0 items-center gap-2 xl:hidden">
        <TypePill template={template} />
        <span className="truncate text-[13px] text-muted">
          <span className="sr-only">Temat: </span>
          <bdi>{subject}</bdi>
        </span>
      </div>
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
  return (
    <div className="flex items-center justify-end gap-1">
      {/* Neutralny przycisk z ramką (D-314) - na liście kilkunastu szablonów fioletowe „Użyj” w każdym wierszu konkurowały ze sobą. */}
      <Link href={wizardHrefFor(template.id)} className={buttonClasses('secondary', 'sm')}>
        Użyj<span className="sr-only"> szablonu {name} w nowej kampanii</span>
      </Link>
      <RowMenu
        label={name}
        items={[
          { label: 'Podgląd', onSelect: () => onOpen(`/dashboard/phishing/templates/${template.id}#podglad`) },
          own
            ? { label: 'Edytuj', onSelect: () => onOpen(`/dashboard/phishing/templates/${template.id}`) }
            : { label: busy ? 'Klonowanie…' : 'Klonuj', onSelect: onClone, disabled: busy },
        ]}
      />
    </div>
  );
}
