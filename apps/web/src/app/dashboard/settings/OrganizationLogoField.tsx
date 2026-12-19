'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import { Trash2, Upload } from '@/components/icons';
import { LOGO_ACCEPT, MAX_LOGO_UPLOAD_BYTES, organizationInitials, organizationLogoSrc } from '@/lib/organization-logo';
import { ConfirmDialog, LiveRegion, Spinner, type LiveMessage } from './settings-ui';

const ACCEPTED_TEXT = 'Dozwolone są pliki PNG, JPEG lub WebP o rozmiarze do 2 MB.';
const UPLOAD_BUTTON_ID = 'ustawienia-logo-przeslij';
const NETWORK_ERROR = 'Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.';

/** Odmowy niezależne od pliku: limit żądań, wygasła sesja, brak uprawnień - wspólne dla wgrania i usunięcia. */
function accessError(status: number): string | null {
  if (status === 429) return 'Zbyt wiele prób. Spróbuj ponownie za minutę.';
  if (status === 401) return 'Sesja wygasła. Zaloguj się ponownie.';
  if (status === 403) return 'Nie masz uprawnień do zmiany logo.';
  return null;
}

/** Komunikat odmowy wgrania: własne teksty dla limitu żądań, za dużego pliku i awarii (API odpowiada tam po angielsku); 400 - tekst z API. */
function uploadError(status: number, data: unknown): string {
  const access = accessError(status);
  if (access) return access;
  if (status >= 500) return 'Nie udało się wgrać logo. Spróbuj ponownie za chwilę.';
  if (status !== 400) return ACCEPTED_TEXT;
  const message = (data as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : ACCEPTED_TEXT;
}

/**
 * Logo organizacji w Ustawieniach (B-242, D-358, makieta D-356): podgląd (albo inicjały z nazwy), „Prześlij logo” i „Usuń”. Akcje są
 * natychmiastowe (poza stopką „Zapisz zmiany”) - jak avatar; usunięcie pyta o potwierdzenie. API koduje obraz od nowa i odrzuca
 * wszystko, co nie jest PNG/JPEG/WebP (SVG też) - tutaj tylko wstępne sprawdzenie rozmiaru i typu, żeby nie wysyłać pliku na próżno.
 */
export default function OrganizationLogoField({ organizationName, initialHash }: { organizationName: string; initialHash: string | null }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [hash, setHash] = useState<string | null>(initialHash);
  const [busy, setBusy] = useState<'upload' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<LiveMessage>(null);
  // Obraz, który się nie wczytał (np. chwilowa awaria) - inicjały zamiast ikony zepsutego obrazka.
  const [broken, setBroken] = useState<string | null>(null);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Ten sam plik da się wybrać ponownie (np. po błędzie).
    event.target.value = '';
    if (!file || busy) return;
    if (file.size > MAX_LOGO_UPLOAD_BYTES || !LOGO_ACCEPT.split(',').includes(file.type)) {
      setMessage({ kind: 'error', text: ACCEPTED_TEXT });
      return;
    }
    setBusy('upload');
    setMessage(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await fetch('/api/organization/logo', { method: 'POST', body });
      const data: unknown = await response.json().catch(() => null);
      const next = (data as { hash?: unknown } | null)?.hash;
      if (!response.ok || typeof next !== 'string') {
        setMessage({ kind: 'error', text: uploadError(response.status, data) });
        return;
      }
      setHash(next);
      setBroken(null);
      setMessage({ kind: 'success', text: 'Logo zapisane' });
      router.refresh(); // nowy wpis w „Historii zmian”
    } catch {
      setMessage({ kind: 'error', text: NETWORK_ERROR });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy('delete');
    setMessage(null);
    try {
      const response = await fetch('/api/organization/logo', { method: 'DELETE' });
      if (!response.ok) {
        setMessage({ kind: 'error', text: accessError(response.status) ?? 'Nie udało się usunąć logo. Spróbuj ponownie za chwilę.' });
        return;
      }
      setHash(null);
      setMessage({ kind: 'success', text: 'Logo usunięte' });
      router.refresh();
    } catch {
      setMessage({ kind: 'error', text: NETWORK_ERROR });
    } finally {
      setBusy(null);
      setConfirming(false);
      // Przycisk „Usuń” znika razem z logo - fokus na „Prześlij logo”, nie na <body>.
      requestAnimationFrame(() => document.getElementById(UPLOAD_BUTTON_ID)?.focus());
    }
  }

  const showImage = hash !== null && broken !== hash;

  return (
    <div className="min-w-0" role="group" aria-labelledby="ustawienia-logo-tytul">
      {/* Etykieta bez znacznika - ta sama wysokość co etykieta pola obok (pola w jednej linii). */}
      <p id="ustawienia-logo-tytul" className="mb-1.5 text-[13px] font-medium text-ink-2">
        Logo organizacji
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {showImage ? (
          // eslint-disable-next-line @next/next/no-img-element -- obraz z własnego API (BFF), zmienny adres ze skrótem treści
          <img
            src={organizationLogoSrc(hash)}
            alt={`Logo organizacji ${organizationName}`}
            onError={() => setBroken(hash)}
            // Białe tło pod przezroczystym znakiem - logo wygląda tak samo w obu motywach i na wydruku.
            className="h-11 w-auto max-w-[132px] shrink-0 rounded-btn border border-border bg-white object-contain p-1"
          />
        ) : (
          <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-btn border border-border bg-raised text-sm font-bold">
            {organizationInitials(organizationName)}
          </span>
        )}
        <input ref={inputRef} type="file" accept={LOGO_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="logo-plik" onChange={(event) => void onFile(event)} />
        <Button id={UPLOAD_BUTTON_ID} variant="secondary" onClick={() => !busy && inputRef.current?.click()} aria-disabled={busy !== null} aria-busy={busy === 'upload'} aria-describedby="ustawienia-logo-opis">
          {busy === 'upload' ? <Spinner /> : <Upload className="h-4 w-4" aria-hidden="true" />}
          {busy === 'upload' ? 'Wgrywanie…' : hash ? 'Zmień logo' : 'Prześlij logo'}
        </Button>
        {hash && (
          <Button variant="ghost" onClick={() => !busy && setConfirming(true)} aria-disabled={busy !== null}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Usuń
          </Button>
        )}
      </div>
      <p id="ustawienia-logo-opis" className="mt-1.5 text-[13px] leading-relaxed text-muted">
        PNG, JPEG lub WebP do 2 MB. Widoczne w pakiecie dowodów szkoleń (wydruk i PDF).
      </p>
      <LiveRegion message={message} className="mt-1 empty:min-h-0" />
      {confirming && (
        <ConfirmDialog
          id="usun-logo"
          title="Usunąć logo organizacji?"
          confirmLabel="Usuń logo"
          confirmVariant="danger"
          busy={busy === 'delete'}
          onConfirm={() => void remove()}
          onCancel={() => setConfirming(false)}
        >
          <p>W pakiecie dowodów zostanie sama nazwa organizacji. Logo można wgrać ponownie.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
