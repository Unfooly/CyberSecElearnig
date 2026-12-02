'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import Card, { CardHeader } from '@/components/ui/Card';
import { formatDateTime } from '@/lib/datetime';
import { describeSettingsChange, isSettingsHistoryPage, type SettingsHistoryEntry, type SettingsHistoryPage } from '@/lib/settings-history';

/**
 * „Historia zmian” ustawień organizacji (B-199, D-246): kto, kiedy i co zmienił - najnowsze pierwsze, starsze stronami. Wpisów nie da się
 * zmienić ani usunąć; przechowujemy je do usunięcia organizacji. Wglądy w wyniki osobowe mają osobny dziennik (karta wyników osobowych).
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
      setError('Nie udało się połączyć z serwerem.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mt-6" id="historia-zmian">
      <CardHeader title="Historia zmian" />
      <div className="p-5 text-sm">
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
                  <span className="block break-words">
                    <span className="font-semibold">{subject}</span> - {change}
                  </span>
                  <span className="block break-words text-xs text-muted">
                    <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, timezone)}</time> · {entry.actorEmail}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {cursor && (
          <div className="mt-4">
            <Button variant="secondary" size="sm" onClick={() => void loadOlder()} aria-disabled={busy}>
              {busy ? 'Wczytywanie…' : 'Pokaż starsze zmiany'}
            </Button>
          </div>
        )}
        <p role="alert" className={error ? 'mt-4 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger' : 'sr-only'}>
          {error ?? ''}
        </p>
      </div>
    </Card>
  );
}
