'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import Card, { CardHeader } from '@/components/ui/Card';
import { formatDateLong, formatDateTime } from '@/lib/datetime';

export interface OutlookConnection {
  id: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
}

/**
 * Własne połączenia dodatku „Zgłoś phishing” w Outlooku (D-285) w ustawieniach konta: gdzie dodatek jest połączony i odłączenie
 * pojedynczego połączenia (np. stary komputer). Połączenie pozwala wyłącznie zgłaszać wiadomości.
 */
export default function OutlookConnections({ initial }: { initial: OutlookConnection[] }) {
  const [items, setItems] = useState(initial);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function revoke(id: string) {
    if (busyId) return;
    setBusyId(id);
    setError(null);
    try {
      const response = await fetch(`/api/report-tokens/${encodeURIComponent(id)}`, { method: 'DELETE' });
      // 404 = już odłączone (np. w innej karcie) - wynik ten sam.
      if (response.ok || response.status === 404) {
        setItems((current) => current.filter((item) => item.id !== id));
        return;
      }
      const data = await response.json().catch(() => null);
      setError(data?.message ?? 'Nie udało się odłączyć dodatku.');
    } catch {
      setError('Nie udało się połączyć z serwerem.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card id="outlook">
      <CardHeader title="Dodatek „Zgłoś phishing” w Outlooku" />
      <div className="space-y-3 p-5 text-sm">
        {items.length === 0 ? (
          <p className="text-muted">Dodatek nie jest połączony z Twoim kontem. Połączysz go przyciskiem „Zgłoś phishing” w Outlooku, jeśli Twoja firma go wdrożyła.</p>
        ) : (
          <>
            <p className="text-muted">Połączenia pozwalają wyłącznie zgłaszać wiadomości. Odłącz te, których już nie używasz.</p>
            <ul className="divide-y divide-border rounded-btn border border-border">
              {items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                  <div>
                    <p className="font-semibold">Połączono {formatDateLong(item.createdAt)}</p>
                    <p className="text-muted">
                      Ostatnio użyte: {formatDateTime(item.lastUsedAt, undefined, 'jeszcze nie')} · ważne do {formatDateLong(item.expiresAt)}
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => void revoke(item.id)} aria-disabled={busyId !== null}>
                    Odłącz
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
        <p role="alert" className={error ? 'rounded-btn bg-danger-soft px-3 py-2 font-semibold text-danger' : 'sr-only'}>
          {error ?? ''}
        </p>
      </div>
    </Card>
  );
}
