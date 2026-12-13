'use client';

import { useState, type ReactNode } from 'react';
import { History } from 'lucide-react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import { formatDateTime } from '@/lib/datetime';
import { describeSettingsChange, isSettingsHistoryPage, type SettingsHistoryEntry, type SettingsHistoryPage } from '@/lib/settings-history';
import InfoTip from '@/components/ui/InfoTip';
import { LiveRegion, Spinner } from './settings-ui';

/**
 * „Historia zmian” ustawień organizacji (B-199, D-246) - osobna karta pod sekcjami Organizacja, Pracownicy i Powiadomienia (D-304): kto, kiedy i co zmienił - najnowsze
 * pierwsze, starsze stronami. Wpisów nie da się zmienić ani usunąć; przechowujemy je do usunięcia organizacji. Wglądy w wyniki osobowe mają
 * osobny dziennik (sekcja „Prywatność wyników”).
 */
export default function SettingsHistory({ initial, timezone }: { initial: SettingsHistoryPage; timezone?: string }) {
  const [items, setItems] = useState<SettingsHistoryEntry[]>(initial.items);
  const [cursor, setCursor] = useState<string | null>(initial.nextCursor);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    // Osobna karta pod sekcją (D-314): czysta lista wierszy - zdarzenie po lewej, data i osoba po prawej; zakres dziennika w dymku „i”.
    <HistoryCard>
      <div className="text-sm">
        {items.length === 0 ? (
          <p className="px-5 py-5 text-muted sm:px-6">Nikt jeszcze nie zmieniał tych ustawień.</p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((entry) => {
              const { subject, change } = describeSettingsChange(entry);
              return (
                <li key={entry.id} className="flex flex-col gap-0.5 px-5 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6 sm:px-6">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {subject}: {change}
                  </span>
                  <span className="shrink-0 text-[13px] text-muted [overflow-wrap:anywhere] sm:text-right">
                    <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, timezone)}</time>, {entry.actorEmail}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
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
    </HistoryCard>
  );
}

/** Rama karty „Historia zmian” (także dla komunikatu o błędzie wczytania na stronie ustawień). */
export function HistoryCard({ children }: { children: ReactNode }) {
  return (
    <Card id="historia-zmian" role="region" aria-labelledby="historia-zmian-naglowek">
      <div className="flex items-center gap-3 border-b border-border px-5 py-4 sm:px-6">
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-raised text-muted">
          <History className="h-4 w-4" aria-hidden="true" />
        </span>
        <h2 id="historia-zmian-naglowek" className="text-[15px] font-semibold">
          Historia zmian
        </h2>
        <InfoTip label="O historii zmian">
          Kto i kiedy zmienił ustawienia organizacji: kierownictwo, ścieżkę NIS2 dla zarządu, samodzielne dołączanie, ranking, przypomnienia,
          strefę czasową, trudność symulacji działów i reakcje automatyczne. Wpisów nie można zmienić ani usunąć.
        </InfoTip>
      </div>
      {children}
    </Card>
  );
}
