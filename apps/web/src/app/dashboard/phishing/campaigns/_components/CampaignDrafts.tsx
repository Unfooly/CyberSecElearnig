'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ArrowRight } from '@/components/icons';
import Button, { FOCUS_RING, buttonClasses } from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Pill from '@/components/ui/Pill';
import { RowList, RowMenu, type RowColumn } from '@/components/ui/RowList';
import { TableFooter } from '@/components/ui/Table';
import { formatDateRange, formatDateTime } from '@/lib/datetime';
import type { CampaignDraftListItem } from '@/lib/phishing-types';
import { plural } from '@/lib/plural';
import { untrustedText } from '@/lib/untrusted-text';
import { draftHref } from './campaigns-url';

/** Nazwa szkicu do pokazania; pusty szkic nie ma jeszcze nazwy. */
export const draftName = (draft: CampaignDraftListItem) => untrustedText(draft.name) || 'Bez nazwy';

function audienceLabel(draft: CampaignDraftListItem): string {
  if (draft.audienceType === 'ALL') return 'Wszyscy aktywni';
  if (draft.audienceType === 'DEPARTMENTS') {
    return draft.departmentCount > 0 ? `${draft.departmentCount} ${plural(draft.departmentCount, 'dział', 'działy', 'działów')}` : 'Działy do wybrania';
  }
  return draft.userCount > 0 ? `${draft.userCount} ${plural(draft.userCount, 'osoba', 'osoby', 'osób')}` : 'Osoby do wskazania';
}

const windowLabel = (draft: CampaignDraftListItem, timezone?: string) =>
  draft.windowStart && draft.windowEnd ? formatDateRange(draft.windowStart, draft.windowEnd, timezone) : 'Okno do ustalenia';

/**
 * Lista szkiców kampanii (D-357, zakładka „Szkice” wg makiety Kampanii): niedokończone kreatory zapisane na serwerze. „Edytuj”
 * otwiera kreator z danymi szkicu; „Usuń szkic” pyta o potwierdzenie. Szkic nie ma wyników ani odbiorców - kolumny pokazują wybory
 * (grono jako liczby, bez osób). Nazwa to dane użytkownika: tylko tekst.
 */
export default function CampaignDrafts({
  drafts,
  total,
  timezone,
  toolbar,
  onDeleted,
  onClearSearch,
}: {
  /** Szkice po filtrze szukania. */
  drafts: CampaignDraftListItem[];
  /** Wszystkie szkice organizacji (przed szukaniem). */
  total: number;
  timezone?: string;
  toolbar: ReactNode;
  onDeleted: (name: string) => void;
  onClearSearch: () => void;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState<CampaignDraftListItem | null>(null);

  const columns: RowColumn<CampaignDraftListItem>[] = [
    {
      key: 'name',
      header: 'Kampania',
      cell: (draft) => (
        <div className="min-w-0 py-2.5">
          <Link
            href={draftHref(draft.id)}
            className={`line-clamp-2 min-w-0 font-semibold text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] hover:text-accent ${FOCUS_RING}`}
          >
            <bdi>{draftName(draft)}</bdi>
          </Link>
          <p className="mt-0.5 truncate text-[13px] text-muted">
            {draft.templateName ? <bdi>{untrustedText(draft.templateName)}</bdi> : 'Szablon do wybrania'}
          </p>
          {/* Węziej grono i okno są pod nazwą (kolumny pojawiają się od 1360 i 1680 px, jak na liście kampanii). */}
          <p className="mt-0.5 text-[13px] tabular-nums text-muted [@media(min-width:1680px)]:hidden">
            {windowLabel(draft, timezone)}
            <span className="[@media(min-width:1360px)]:hidden">
              {' · '}
              {audienceLabel(draft)}
            </span>
          </p>
        </div>
      ),
    },
    { key: 'audience', header: 'Odbiorcy', wideOnly: true, className: 'whitespace-nowrap w-[190px]', cell: audienceLabel },
    {
      key: 'window',
      header: 'Okno wysyłki',
      extraWideOnly: true,
      className: 'whitespace-nowrap w-[17%]',
      cellClassName: 'truncate tabular-nums',
      cell: (draft) => windowLabel(draft, timezone),
    },
    {
      key: 'updated',
      header: 'Zmieniono',
      hideOnPhone: true,
      className: 'whitespace-nowrap md:w-[170px]',
      cellClassName: 'tabular-nums',
      cell: (draft) => formatDateTime(draft.updatedAt, timezone),
    },
    { key: 'status', header: 'Status', className: 'w-[96px] sm:w-[136px]', cell: () => <Pill tone="off">Szkic</Pill> },
  ];

  return (
    <>
      <RowList
        label="Szkice kampanii"
        columns={columns}
        rows={drafts}
        rowKey={(draft) => draft.id}
        rowClassName="relative hover:[&>td]:bg-raised"
        rowTestId="draft-row"
        toolbar={toolbar}
        empty={
          <div className="px-5 py-12 text-center">
            <h2 className="text-base font-bold text-ink">{total === 0 ? 'Nie masz żadnych szkiców' : 'Brak szkiców pasujących do frazy'}</h2>
            <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted">
              {total === 0
                ? 'W kreatorze kampanii kliknij „Zapisz szkic”, żeby dokończyć kampanię później.'
                : 'Zmień frazę albo pokaż wszystkie szkice.'}
            </p>
            {total === 0 ? (
              <Link href="/dashboard/phishing/campaigns/new" className={`${buttonClasses('secondary')} mt-4`}>
                Nowa kampania
              </Link>
            ) : (
              <button type="button" className={`${buttonClasses('secondary')} mt-4`} onClick={onClearSearch}>
                Pokaż wszystkie szkice
              </button>
            )}
          </div>
        }
        footer={<TableFooter summary={`${drafts.length} ${plural(drafts.length, 'szkic', 'szkice', 'szkiców')}`} />}
        actionsClassName="w-[52px] sm:w-[60px] xl:w-[190px]"
        actionsHeaderClassName="sr-only xl:not-sr-only xl:block xl:px-3 xl:text-left xl:text-[13px] xl:font-medium xl:text-muted"
        actions={(draft) => {
          const name = draftName(draft);
          return (
            // relative z-10: nad linkiem na cały wiersz.
            <div className="relative flex items-center justify-end gap-1 xl:justify-between">
              <Link href={draftHref(draft.id)} aria-label={`Edytuj szkic: ${name}`} className={`${buttonClasses('secondary', 'sm')} z-10 hidden xl:inline-flex`}>
                Edytuj
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
              <RowMenu
                label={name}
                items={[
                  { label: 'Edytuj szkic', onSelect: () => router.push(draftHref(draft.id)) },
                  { label: 'Usuń szkic', danger: true, onSelect: () => setDeleting(draft) },
                ]}
              />
            </div>
          );
        }}
      />
      {deleting && (
        <DeleteDraftModal
          draft={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            const name = draftName(deleting);
            setDeleting(null);
            onDeleted(name);
          }}
        />
      )}
    </>
  );
}

/** Potwierdzenie usunięcia szkicu - nieodwracalne, ale nic nie zostało wysłane. */
function DeleteDraftModal({ draft, onClose, onDeleted }: { draft: CampaignDraftListItem; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/phishing/campaign-drafts/${draft.id}`, { method: 'DELETE' });
      // 404: szkic usunięty w innej karcie albo uruchomiony jako kampania - z punktu widzenia listy już go nie ma.
      if (!response.ok && response.status !== 404) {
        // Awaria serwera ma własny komunikat (API odpowiada wtedy ogólnym tekstem po angielsku).
        const data = response.status >= 500 ? null : await response.json().catch(() => null);
        setError(typeof data?.message === 'string' ? data.message : 'Nie udało się usunąć szkicu. Spróbuj ponownie za chwilę.');
        return;
      }
      onDeleted();
    } catch {
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal labelledBy="delete-draft-title" onClose={onClose}>
      <h2 id="delete-draft-title" className="text-lg font-bold tracking-[-0.01em]">
        Usunąć szkic kampanii?
      </h2>
      <p className="mt-2 text-sm [overflow-wrap:anywhere]">
        <bdi>{draftName(draft)}</bdi>
      </p>
      <p className="mt-2 text-sm text-muted">Szkic niczego nie wysłał. Tego nie da się cofnąć.</p>
      {error && (
        <p role="alert" className="mt-4 rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger-ink">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Nie, zostaw
        </Button>
        <Button variant="danger" onClick={() => void remove()} disabled={busy}>
          {busy ? 'Usuwanie…' : 'Tak, usuń szkic'}
        </Button>
      </div>
    </Modal>
  );
}
