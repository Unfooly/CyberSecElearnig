'use client';

import { useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import Card, { CardHeader } from '@/components/ui/Card';
import { formatDateTime } from '@/lib/datetime';
import type { PhishingTemplate, TemplateDraft, TemplateGeneratorStatus } from '@/lib/phishing-types';
import TemplateEditor from './TemplateEditor';

// Ten sam limit co w BFF i apps/api - za duży plik nie wychodzi z przeglądarki.
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
// Zerwane połączenie mogło zużyć miejsce w limicie (D-284) - licznik na stronie może być nieaktualny.
const CONNECTION_LOST =
  'Nie udało się połączyć z serwerem. Spróbuj ponownie później; odśwież stronę, aby zobaczyć aktualny limit generowań.';

/** Szkic z generatora jako „szablon” dla edytora w trybie create (bez id - jeszcze niezapisany). */
export function draftAsTemplate(draft: TemplateDraft, senderDomain: string | null): PhishingTemplate {
  return {
    id: '',
    scope: 'ORGANIZATION',
    key: null,
    ...draft,
    // Miniatura galerii liczy serwer po zapisie; edytor jej nie używa.
    bodyPreview: '',
    senderAddress: senderDomain ? `${draft.senderLocalPart}@${senderDomain}` : null,
    sourceTemplateId: null,
    updatedAt: '',
  };
}

function limitText(remaining: number, limit: number, resetsAt: string | null): string {
  if (remaining > 0) {
    return `Pozostało ${remaining} z ${limit} generowań w ciągu 24 godzin (limit organizacji).`;
  }
  return resetsAt
    ? `Wykorzystano limit ${limit} generowań w ciągu 24 godzin. Kolejne będzie możliwe ${formatDateTime(resetsAt)}.`
    : `Wykorzystano limit ${limit} generowań w ciągu 24 godzin.`;
}

/**
 * Generator szkicu szablonu ze zrzutu prawdziwego maila (D-284): wgranie zrzutu z ostrzeżeniem o danych osobowych,
 * potem szkic w zwykłym edytorze (tryb create). Szkic żyje tylko w tej stronie - nic nie jest zapisane do „Zapisz”.
 */
export default function GenerateTemplateFlow({ status, senderDomain }: { status: TemplateGeneratorStatus; senderDomain: string | null }) {
  const [file, setFile] = useState<File | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(status.remaining);
  const [resetsAt, setResetsAt] = useState(status.resetsAt);
  const [draft, setDraft] = useState<TemplateDraft | null>(null);

  // W trakcie generowania (do ok. 80 s) wyjście ze strony gubi wynik, a miejsce w limicie i tak się zużyje.
  useEffect(() => {
    if (!busy) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [busy]);

  function pickFile(selected: File | null) {
    setError(null);
    if (selected && !ACCEPTED_TYPES.includes(selected.type)) {
      setFile(null);
      setError('Wybierz zrzut ekranu w formacie PNG, JPEG lub WebP.');
      return;
    }
    if (selected && selected.size > MAX_UPLOAD_BYTES) {
      setFile(null);
      setError('Plik jest za duży (maksymalnie 5 MB).');
      return;
    }
    setFile(selected);
  }

  async function generate() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      const response = await fetch('/api/phishing/templates/generate', { method: 'POST', body: form });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 429 && data?.code === 'GENERATION_LIMIT_REACHED') {
          setRemaining(0);
          setResetsAt(typeof data.resetsAt === 'string' ? data.resetsAt : null);
        } else if (response.status === 429) {
          // Limit żądań na minutę (throttler) - jego komunikat jest techniczny i po angielsku.
          setError('Zbyt wiele prób w krótkim czasie. Odczekaj minutę i spróbuj ponownie.');
          return;
        } else if (response.status === 422) {
          // Nieudane generowanie też zużywa miejsce w limicie (koszt u dostawcy już poniesiony).
          setRemaining((value) => Math.max(0, value - 1));
        } else if (response.status === 502 || response.status === 504) {
          setError(CONNECTION_LOST);
          return;
        }
        const text = Array.isArray(data?.message) ? data.message[0] : data?.message;
        setError(text ?? 'Nie udało się przygotować szkicu. Spróbuj ponownie później.');
        return;
      }
      setDraft(data.draft as TemplateDraft);
      setRemaining(typeof data.remaining === 'number' ? data.remaining : remaining - 1);
    } catch {
      setError(CONNECTION_LOST);
    } finally {
      setBusy(false);
    }
  }

  if (draft) {
    return (
      <div className="space-y-4">
        <div role="note" className="flex flex-wrap items-center justify-between gap-3 rounded-btn bg-accent-soft px-4 py-3 text-sm text-accent-ink">
          <span>
            <strong>Szkic ze zrzutu - jeszcze niezapisany.</strong> Sprawdź temat, nadawcę, treść i lekcję. Adresy stron, e-maile i
            numery zostały zastąpione znacznikami w nawiasach kwadratowych. {limitText(remaining, status.limit, resetsAt)}
          </span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              if (window.confirm('Odrzucić ten szkic i wgrać inny zrzut?')) {
                setDraft(null);
                setFile(null);
                setConfirmed(false);
              }
            }}
          >
            Wgraj inny zrzut
          </Button>
        </div>
        <TemplateEditor template={draftAsTemplate(draft, senderDomain)} edits={[]} mode="create" />
      </div>
    );
  }

  const limitReached = remaining <= 0;
  return (
    <Card>
      <CardHeader title="Zrzut ekranu maila" />
      <div className="max-w-2xl space-y-4 p-5">
        <p className="text-sm text-muted">
          Wgraj zrzut ekranu prawdziwego maila phishingowego (z tematem, nadawcą i treścią). Przygotujemy szkic szablonu symulacji z jednym
          linkiem śledzącym i lekcją „po czym poznać”, który poprawisz przed zapisem.
        </p>
        <p role="note" className="rounded-btn border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-warning-ink">
          <strong>Zamaż dane osobowe przed wgraniem</strong> (imiona i nazwiska, adresy e-mail, numery telefonów i kont). Obraz trafia do
          zewnętrznego dostawcy AI (Anthropic, przetwarzanie w USA) i nie jest u nas zapisywany.
        </p>
        <div>
          <label htmlFor="screenshot" className="mb-1 block text-sm font-semibold">
            Plik PNG, JPEG lub WebP (do 5 MB)
          </label>
          <input
            id="screenshot"
            type="file"
            accept={ACCEPTED_TYPES.join(',')}
            disabled={busy || limitReached}
            onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
            className="block w-full text-sm file:mr-3 file:h-9 file:rounded-btn file:border file:border-border file:bg-surface file:px-3 file:text-sm file:font-semibold"
          />
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />
          <span>Usunąłem(-am) albo zamazałem(-am) dane osobowe na zrzucie.</span>
        </label>
        <p className="text-sm text-muted">{limitText(remaining, status.limit, resetsAt)}</p>
        {error && (
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={generate} disabled={!file || !confirmed || busy || limitReached}>
            {busy ? 'Przygotowywanie szkicu…' : 'Wygeneruj szkic'}
          </Button>
          {busy && (
            <span role="status" className="text-sm text-muted">
              To może potrwać do minuty.
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}
