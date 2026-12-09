'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import { formatDateTime } from '@/lib/datetime';
import { describeSettingsChange, isSettingsHistoryPage, type SettingsHistoryEntry, type SettingsHistoryPage } from '@/lib/settings-history';
import { LiveRegion, Spinner, Subsection } from './settings-ui';

/**
 * „Historia zmian” ustawień organizacji (B-199, D-246) w sekcji „Organizacja” (ustawienia v3, D-291): kto, kiedy i co zmienił - najnowsze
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
    <Subsection id="historia-zmian" title="Historia zmian" description="Kto i kiedy zmienił ustawienia organizacji.">
      <div className="text-sm">
        <p className="text-muted">
          Kto i kiedy zmienił ustawienia organizacji: kierownictwo, ścieżkę NIS2 dla zarządu, samodzielne dołączanie, ranking, przypomnienia,
          strefę czasową, trudność symulacji działów i reakcje automatyczne. Wpisów nie można zmienić ani usunąć.
        </p>
        {items.length === 0 ? (
          <p className="mt-4 text-muted">Nikt jeszcze nie zmieniał tych ustawień.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {items.map((entry) => {
              const { subject, change } = describeSettingsChange(entry);
              return (
                <li key={entry.id} className="py-2">
                  <span className="block [overflow-wrap:anywhere]">
                    <span className="font-semibold">{subject}</span> - {change}
                  </span>
                  <span className="block text-xs text-muted [overflow-wrap:anywhere]">
                    <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, timezone)}</time> · {entry.actorEmail}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {cursor && (
          <div className="mt-4">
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
          </div>
        )}
        <LiveRegion message={error ? { kind: 'error', text: error } : null} className="mt-3" />
      </div>
    </Subsection>
  );
}
