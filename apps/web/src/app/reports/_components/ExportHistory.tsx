'use client';

import { useEffect, useState } from 'react';
import { History } from '@/components/icons';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { formatDateTime } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import { SOURCE_LABELS, STATUS_LABELS, isReportExportList, type ReportExportEntry, type ReportSource, type ReportStatus } from '@/lib/threat-report-types';
import { untrustedText } from './inbox-url';

const PERIOD_TEXT: Record<string, string> = { '30': 'ostatnie 30 dni', '90': 'ostatnie 90 dni', '365': 'ostatni rok', all: 'cały okres' };

/** Filtry eksportu słowami. Nieznana wartość (nowsze API) nie jest pokazywana wprost - „inny”. */
export function exportFilters(entry: ReportExportEntry): string {
  const parts = [`okres: ${PERIOD_TEXT[entry.period] ?? 'inny'}`];
  if (entry.status) parts.push(`status: ${(STATUS_LABELS[entry.status as ReportStatus] ?? 'inny').toLocaleLowerCase('pl')}`);
  if (entry.source) parts.push(`źródło: ${SOURCE_LABELS[entry.source as ReportSource] ?? 'inne'}`);
  if (entry.searchUsed) parts.push('z wyszukiwaniem');
  return parts.join(', ');
}

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'ready'; items: ReportExportEntry[]; total: number };

/**
 * „Historia eksportów” na stronie Zgłoszenia (B-241, D-359): kto i kiedy pobrał raport, z jakimi filtrami i ile zgłoszeń. Dane
 * wczytywane dopiero po otwarciu okna (za każdym razem od nowa - świeży eksport jest od razu na liście).
 */
export default function ExportHistory({ timezone }: { timezone?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <History size={16} aria-hidden="true" />
        Historia eksportów
      </Button>
      {open && <ExportHistoryDialog timezone={timezone} onClose={() => setOpen(false)} />}
    </>
  );
}

function ExportHistoryDialog({ timezone, onClose }: { timezone?: string; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/threat-reports/inbox/exports', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body: unknown = await response.json().catch(() => null);
        setLoaded(response.ok && isReportExportList(body) ? { state: 'ready', items: body.items, total: body.total } : { state: 'error' });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ state: 'error' });
      });
    return () => controller.abort();
  }, []);

  return (
    <Modal labelledBy="historia-eksportow-tytul" describedBy="historia-eksportow-opis" onClose={onClose} panelClassName="sm:max-w-xl" closeOnBackdrop>
      <h2 id="historia-eksportow-tytul" className="text-lg font-bold">
        Historia eksportów
      </h2>
      <p id="historia-eksportow-opis" className="mt-1 text-sm text-muted">
        Każde pobranie raportu zgłoszeń zostawia wpis widoczny dla administratorów organizacji. Pokazujemy 50 ostatnich.
      </p>
      {/* Czytnik ekranu dostaje krótki stan (nie całą listę 50 wpisów); błąd ogłasza własne `role="alert"`. */}
      <p role="status" className="sr-only">
        {loaded.state === 'loading' ? 'Wczytywanie historii eksportów…' : loaded.state === 'ready' ? `Wczytano wpisy: ${loaded.items.length}.` : ''}
      </p>
      <div className="mt-4 max-h-[60vh] overflow-y-auto">
        {loaded.state === 'loading' && (
          <p aria-hidden="true" className="py-6 text-center text-sm text-muted">
            Wczytywanie…
          </p>
        )}
        {loaded.state === 'error' && (
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink">
            Nie udało się wczytać historii eksportów. Spróbuj ponownie za chwilę.
          </p>
        )}
        {loaded.state === 'ready' && loaded.items.length === 0 && <p className="py-6 text-center text-sm text-muted">Nikt jeszcze nie pobrał raportu zgłoszeń.</p>}
        {loaded.state === 'ready' && loaded.total > loaded.items.length && (
          // Starsze wpisy nie znikają - widać, że jest ich więcej niż na liście.
          <p className="mb-1 rounded-btn bg-raised px-3 py-2 text-sm text-ink-2">
            Łącznie {loaded.total} {plural(loaded.total, 'eksport', 'eksporty', 'eksportów')} - poniżej {loaded.items.length} ostatnich.
          </p>
        )}
        {loaded.state === 'ready' && loaded.items.length > 0 && (
          <ul className="divide-y divide-border">
            {loaded.items.map((entry) => (
              <li key={entry.id} className="py-3 text-sm">
                <p className="font-semibold text-ink">
                  {entry.rowCount} {plural(entry.rowCount, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń')}
                  {entry.truncated ? ' (limit pliku - lista była dłuższa)' : ''}
                </p>
                <p className="mt-0.5 text-muted">{exportFilters(entry)}</p>
                <p className="mt-0.5 break-words text-muted">
                  {formatDateTime(entry.createdAt, timezone)} · <span translate="no">{untrustedText(entry.actorEmail)}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-5 flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          Zamknij
        </Button>
      </div>
    </Modal>
  );
}
