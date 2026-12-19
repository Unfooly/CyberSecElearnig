'use client';

import { useId, useState, type ReactNode } from 'react';
import { History, X } from '@/components/icons';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { formatDateTime } from '@/lib/datetime';
import { describeSettingsChange, isSettingsHistoryPage, type SettingsHistoryEntry, type SettingsHistoryPage } from '@/lib/settings-history';
import InfoTip from '@/components/ui/InfoTip';
import { LiveRegion, SettingsSection, Spinner } from './settings-ui';

/**
 * „Historia zmian” ustawień organizacji (B-199, D-246) - osobna karta pod sekcjami Organizacja, Pracownicy i Powiadomienia (D-304): kto, kiedy i co zmienił - najnowsze
 * pierwsze, starsze stronami. Wpisów nie da się zmienić ani usunąć; przechowujemy je do usunięcia organizacji. Wglądy w wyniki osobowe mają
 * osobny dziennik (sekcja „Prywatność wyników”).
 * D-328: na stronie tylko ostatnia zmiana i przycisk „Wyświetl historię zmian” - pełna lista w oknie nad stroną (przy wielu wpisach strona
 * Ustawień nie rośnie). Dociągnięte starsze strony zostają po zamknięciu okna.
 */
export default function SettingsHistory({ initial, timezone }: { initial: SettingsHistoryPage; timezone?: string }) {
  const [items, setItems] = useState<SettingsHistoryEntry[]>(initial.items);
  const [cursor, setCursor] = useState<string | null>(initial.nextCursor);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const titleId = useId();

  async function loadOlder() {
    if (!cursor || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/organization/settings/history?cursor=${encodeURIComponent(cursor)}`, { cache: 'no-store' });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok || !isSettingsHistoryPage(data)) {
        setError('Nie udało się wczytać starszych zmian. Spróbuj ponownie za chwilę.');
        return;
      }
      setItems((current) => [...current, ...data.items.filter((item) => !current.some((known) => known.id === item.id))]);
      setCursor(data.nextCursor);
    } catch {
      setError('Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.');
    } finally {
      setBusy(false);
    }
  }

  const latest = items[0];
  const latestChange = latest ? describeSettingsChange(latest) : null;
  const latestText = latestChange ? `${latestChange.subject}: ${latestChange.change}` : '';

  return (
    // Osobna karta pod sekcją (D-314); na stronie tylko ostatnia zmiana i przycisk okna (D-328), zakres dziennika w dymku „i”.
    <HistoryCard>
      <div className="flex flex-col gap-3 px-5 py-4 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
        {latest ? (
          // Makieta D-356: zmiana pogrubiona, data i osoba w drugiej linii.
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p>
              <span className="text-muted">Ostatnia zmiana: </span>
              <strong className="font-semibold text-ink">{latestText}</strong>
            </p>
            <p className="mt-0.5 text-[13px] text-muted">
              <time dateTime={latest.createdAt}>{formatDateTime(latest.createdAt, timezone)}</time> · {latest.actorEmail}
            </p>
          </div>
        ) : (
          <p className="text-muted">Nikt jeszcze nie zmieniał tych ustawień.</p>
        )}
        {latest && (
          <Button variant="secondary" onClick={() => setOpen(true)} aria-haspopup="dialog" className="shrink-0 self-start sm:self-auto">
            Wyświetl historię zmian
          </Button>
        )}
      </div>

      {open && (
        // Bez danych do utracenia - klik w tło też zamyka. Lista przewija się w oknie (max 92% wysokości ekranu), nie na stronie.
        <Modal labelledBy={titleId} onClose={() => setOpen(false)} closeOnBackdrop surface="plain" panelClassName="sm:max-w-3xl !p-0">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border bg-surface px-5 py-4 sm:px-6">
            <h2 id={titleId} className="text-base font-semibold text-ink">
              Historia zmian
            </h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Zamknij historię zmian"
              className={`grid h-9 w-9 place-items-center rounded-btn text-muted hover:bg-hover hover:text-ink ${FOCUS_RING}`}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="text-sm">
            <ul className="divide-y divide-border">
              {items.map((entry) => (
                // Wiersz wg makiety (D-304): zdarzenie po lewej, data i osoba po prawej.
                <li key={entry.id} className="flex flex-col gap-0.5 px-5 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6 sm:px-6">
                  <HistoryLine entry={entry} timezone={timezone} />
                </li>
              ))}
            </ul>
            {(cursor || error) && (
              <div className="border-t border-border px-5 py-3.5 sm:px-6">
                {cursor && (
                  <Button variant="secondary" size="sm" onClick={() => void loadOlder()} aria-disabled={busy} aria-busy={busy}>
                    {busy ? (
                      <>
                        <Spinner />
                        Wczytywanie…
                      </>
                    ) : (
                      'Pokaż starsze zmiany'
                    )}
                  </Button>
                )}
                <LiveRegion message={error ? { kind: 'error', text: error } : null} className={cursor ? 'mt-2' : ''} />
              </div>
            )}
          </div>
        </Modal>
      )}
    </HistoryCard>
  );
}

/** Jeden wpis listy w oknie: „zdarzenie: zmiana” po lewej, „data · osoba” po prawej. */
function HistoryLine({ entry, timezone }: { entry: SettingsHistoryEntry; timezone?: string }) {
  const { subject, change } = describeSettingsChange(entry);
  return (
    <>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {subject}: {change}
      </span>
      <span className="shrink-0 text-[13px] text-muted [overflow-wrap:anywhere] sm:text-right">
        <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, timezone)}</time> · {entry.actorEmail}
      </span>
    </>
  );
}

/** Sekcja „Historia zmian” (także dla komunikatu o błędzie wczytania na stronie ustawień) - ten sam układ dwukolumnowy co reszta (D-318). */
export function HistoryCard({ children }: { children: ReactNode }) {
  return (
    <SettingsSection
      id="historia-zmian"
      icon={History}
      title="Historia zmian"
      headingLevel={2}
      region
      description="Rejestr ostatnich zmian ustawień organizacji."
      titleAddon={
        <InfoTip label="O historii zmian">
          Obejmuje kierownictwo, ścieżkę NIS2 dla zarządu, samodzielne dołączanie, ranking, przypomnienia, strefę czasową, trudność symulacji
          działów i reakcje automatyczne. Wpisów nie można zmienić ani usunąć.
        </InfoTip>
      }
      flush
    >
      {children}
    </SettingsSection>
  );
}
