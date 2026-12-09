'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import { formatDateTime } from '@/lib/datetime';
import { REPORT_STATUSES, STATUS_LABELS, STATUS_TONES, type AdminInboxItem, type Page, type ReportStatus } from '@/lib/threat-report-types';

const PAGE_SIZE = 25;

/**
 * Skrzynka zgłoszeń dla ORG_ADMIN: lista prawdziwych zgłoszeń (bez treści; treść w szczegółach), filtr statusu, stronicowanie.
 * Wszystko z treści zgłoszeń jest wyświetlane wyłącznie jako TEKST (React escapuje) - nic nie jest interpretowane jako HTML.
 */
export default function AdminInbox() {
  const [status, setStatus] = useState<ReportStatus | ''>('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<AdminInboxItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), ...(status ? { status } : {}) });
      const response = await fetch(`/api/threat-reports/inbox?${query}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setData(null);
        setError(typeof body?.message === 'string' ? body.message : 'Nie udało się pobrać zgłoszeń.');
        return;
      }
      setData(body as Page<AdminInboxItem>);
    } catch {
      setData(null);
      setError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <Card className="overflow-hidden p-0">
      {/* Filtr statusu jako pigułki (makieta 08, D-263) zamiast listy rozwijanej - ten sam wygląd co pigułki listy modułów (D-260).
          Liczba tylko przy aktywnym filtrze („Razem”) - API nie podaje liczb dla każdego statusu (B-207). */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtr statusu">
          {(['', ...REPORT_STATUSES] as const).map((value) => {
            const active = status === value;
            return (
              <button
                key={value || 'ALL'}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setStatus(value);
                  setPage(1);
                }}
                className={`min-h-11 shrink-0 rounded-pill border px-4 py-2 text-sm font-semibold transition-colors ${FOCUS_RING} ${
                  active ? 'border-accent-solid bg-accent-solid text-white' : 'border-border text-muted hover:border-border-strong hover:text-ink'
                }`}
              >
                {value ? STATUS_LABELS[value] : 'Wszystkie'}
              </button>
            );
          })}
        </div>
        {data && <span className="text-sm text-muted">Razem: {data.total}</span>}
      </div>

      {error && (
        // Z ponowieniem (B-190: wcześniej sam komunikat, tabela znikała bez drogi dalej).
        <div role="alert" className="m-5 flex flex-wrap items-center justify-between gap-3 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            Spróbuj ponownie
          </Button>
        </div>
      )}

      {!error && (
        // Lista wierszy jak w makiecie 08 (D-263): temat (link na cały wiersz), pod nim nadawca i data, status po prawej.
        <ul className="divide-y divide-border" aria-label="Zgłoszenia">
          {data?.items.map((item) => (
            <li key={item.id} className="relative flex items-start justify-between gap-3 px-5 py-4 hover:bg-raised" data-testid="report-row">
              <div className="min-w-0">
                {/* Temat i nadawca pochodzą z cudzych maili - mogą być bardzo długie albo bez spacji (adresy); przycięte (B-190).
                    Link rozciągnięty na cały wiersz (after:inset-0), fokus z klawiatury na samym linku. */}
                <Link
                  href={`/reports/${item.id}`}
                  className={`line-clamp-2 break-words font-bold text-ink after:absolute after:inset-0 after:content-[''] hover:text-accent-ink ${FOCUS_RING}`}
                >
                  {item.subject ?? '(treść usunięta po 90 dniach)'}
                </Link>
                {/* Nadawca przycięty, data nigdy - gdy brak miejsca (telefon), przechodzi do nowej linii zamiast zniknąć. */}
                <div className="mt-0.5 flex flex-wrap gap-x-1.5 text-[13px] text-muted">
                  <span className="min-w-0 max-w-full truncate">{item.senderText ?? (item.senderDomain ? `domena: ${item.senderDomain}` : '-')}</span>
                  <span className="whitespace-nowrap" data-testid="report-date">
                    {formatDateTime(item.createdAt)}
                  </span>
                  {/* Źródło zgłoszenia (D-285): przycisk w Outlooku; formularz w panelu bez oznaczenia. */}
                  {item.source === 'OUTLOOK_ADDIN' && <span className="whitespace-nowrap font-semibold text-ink">· z Outlooka</span>}
                </div>
              </div>
              <div className="shrink-0">
                <Pill tone={STATUS_TONES[item.status]}>{STATUS_LABELS[item.status]}</Pill>
              </div>
            </li>
          ))}
          {data && data.items.length === 0 && (
            <li className="px-5 py-6 text-sm text-muted">
              {/* Bez filtra pusta skrzynka to stan „nikt jeszcze nic nie zgłosił” - mówimy, skąd biorą się zgłoszenia (B-190). */}
              {status
                ? 'Brak zgłoszeń o wybranym statusie.'
                : 'Nikt jeszcze niczego nie zgłosił. Pracownicy zgłaszają maile przyciskiem „Zgłoś podejrzany mail” w górnym menu.'}
            </li>
          )}
          {loading && !data && <li className="px-5 py-6 text-sm text-muted">Ładowanie…</li>}
        </ul>
      )}

      {data && pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-sm">
          <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>
            Poprzednia
          </Button>
          <span className="text-muted">
            Strona {data.page} z {pages}
          </span>
          <Button variant="secondary" size="sm" disabled={page >= pages || loading} onClick={() => setPage((current) => current + 1)}>
            Następna
          </Button>
        </div>
      )}
    </Card>
  );
}
