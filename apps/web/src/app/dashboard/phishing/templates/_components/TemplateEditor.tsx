'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Copy, Send } from '@/components/icons';
import Button, { buttonClasses } from '@/components/ui/Button';
import Card, { CardHeader } from '@/components/ui/Card';
import PageHeader from '@/components/ui/PageHeader';
import Pill from '@/components/ui/Pill';
import { formatDateTime } from '@/lib/datetime';
import { TEMPLATE_EDITABLE_FIELDS, type PhishingTemplate, type PhishingTemplateEdit, type TemplatePreview } from '@/lib/phishing-types';
import { TEMPLATE_EDIT_BREADCRUMBS, TEMPLATE_VIEW_BREADCRUMBS } from './templates-url';

// Pola tylko do odczytu (szablon globalny, D-337): szare tło `paper` (na białej karcie widoczne; `raised` było nieodróżnialne), tekst
// w pełnym kolorze - czytelne, ale wyraźnie nieedytowalne.
const INPUT =
  'h-10 w-full rounded-btn border border-border-strong bg-surface px-3 text-sm font-normal focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:cursor-not-allowed disabled:border-border disabled:bg-paper disabled:text-ink';
const TEXTAREA =
  'w-full rounded-btn border border-border-strong bg-surface p-3 font-mono text-[13px] focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:cursor-not-allowed disabled:border-border disabled:bg-paper disabled:text-ink';
const UNSAVED_LEAVE = 'Masz niezapisane zmiany. Wyjść bez zapisywania?';

// Nazwy pól w historii zmian jak etykiety formularza (B-190: historia pokazywała klucze API, np. „bodyHtml, senderLocalPart”).
const FIELD_LABELS: Record<string, string> = {
  name: 'nazwa szablonu',
  subject: 'temat',
  senderName: 'nazwa nadawcy',
  senderLocalPart: 'adres nadawcy',
  bodyHtml: 'treść maila',
  lessonHtml: 'treść lekcji',
};

const ACTION_LABEL: Record<PhishingTemplateEdit['action'], string> = {
  CLONED: 'Utworzono (klon)',
  UPDATED: 'Zmieniono',
  DELETED: 'Usunięto',
  CREATED: 'Utworzono',
};

// Podgląd sanityzowanego HTML w piaskownicy (iframe bez skryptów) - nawet błąd sanityzera nie uruchomi kodu.
// {{trackingLink}} w podglądzie prowadzi donikąd (#).
// Tła ramek są stałe (jak kartka maila, D-295) - nie przełączają się z motywem panelu. Lekcja na ciepłym, bursztynowym tle (D-337).
const MAIL_BG = '#ffffff';
const LESSON_BG = '#fdf6e3';
function PreviewFrame({ title, html, background = MAIL_BG, className = 'h-56' }: { title: string; html: string; background?: string; className?: string }) {
  const doc = `<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light"><base target="_blank"><body style="margin:0;font-family:sans-serif;font-size:14px;line-height:1.5;color:#16111e;background:${background};padding:16px">${html.replaceAll('{{trackingLink}}', '#')}</body>`;
  // Wysokość w całości z `className` (domyślnie h-56) - bez sprzecznych klas wysokości.
  return <iframe title={title} sandbox="" srcDoc={doc} className={`block w-full ${className}`} style={{ background }} />;
}

/**
 * Edytor szablonu. Tryb `create` (D-284, D-354): szkic z generatora ze zrzutu albo pusty „Nowy szablon” - nic jeszcze nie jest zapisane, „Zapisz”
 * tworzy szablon (POST) i przechodzi do jego strony; bez usuwania i historii, a wyjście ostrzega od początku.
 */
export default function TemplateEditor({
  template,
  edits,
  mode = 'edit',
}: {
  template: PhishingTemplate;
  edits: PhishingTemplateEdit[];
  mode?: 'edit' | 'create';
}) {
  const router = useRouter();
  const creating = mode === 'create';
  const readOnly = template.scope === 'GLOBAL' && !creating;
  const domain = template.senderAddress?.split('@')[1] ?? null;

  const [values, setValues] = useState({
    name: template.name,
    subject: template.subject,
    senderName: template.senderName,
    senderLocalPart: template.senderLocalPart,
    bodyHtml: template.bodyHtml,
    lessonHtml: template.lessonHtml,
  });
  const [preview, setPreview] = useState<TemplatePreview | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const previewPlaceholder = previewFailed ? 'Nie udało się wczytać podglądu.' : 'Ładowanie podglądu…';
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | 'clone' | null>(null);
  // Ostatnio zapisane wartości - porównanie z nimi mówi, czy są niezapisane zmiany (B-190: wyjście bez ostrzeżenia gubiło edycję).
  // Szkic (tryb create) nie jest nigdzie zapisany - od początku liczy się jako niezapisany.
  const [saved, setSaved] = useState<typeof values>(
    creating ? (Object.fromEntries(TEMPLATE_EDITABLE_FIELDS.map((field) => [field, ''])) as typeof values) : values,
  );
  const dirty = !readOnly && (Object.keys(values) as (keyof typeof values)[]).some((key) => values[key] !== saved[key]);

  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      // Starsze przeglądarki pokazują ostrzeżenie dopiero przy ustawionym returnValue.
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  function set(name: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  // Podgląd "co zostanie po sanityzacji" - odpytujemy API (jedno źródło prawdy o allow-liście), z opóźnieniem.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/phishing/templates/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bodyHtml: values.bodyHtml, lessonHtml: values.lessonHtml }),
        });
        if (cancelled) return;
        if (response.ok) {
          setPreview((await response.json()) as TemplatePreview);
          setPreviewFailed(false);
        } else {
          setPreviewFailed(true);
        }
      } catch {
        // Brak podglądu nie blokuje edycji - ale nie udajemy, że się ładuje (D-225).
        if (!cancelled) setPreviewFailed(true);
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [values.bodyHtml, values.lessonHtml]);

  async function call(action: 'save' | 'delete' | 'clone') {
    setBusy(action);
    setMessage(null);
    try {
      const url =
        action === 'clone'
          ? `/api/phishing/templates/${encodeURIComponent(template.id)}/clone`
          : creating
            ? '/api/phishing/templates'
            : `/api/phishing/templates/${template.id}`;
      const response = await fetch(url, {
        method: action === 'save' && !creating ? 'PATCH' : action === 'delete' ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...(action === 'delete' ? {} : { body: JSON.stringify(action === 'save' ? values : {}) }),
      });
      const data = response.status === 204 ? null : await response.json().catch(() => null);
      if (!response.ok) {
        const text = Array.isArray(data?.message) ? data.message[0] : data?.message;
        setMessage({ kind: 'error', text: text ?? 'Operacja nie powiodła się.' });
        return;
      }
      if (action === 'delete') {
        router.push('/dashboard/phishing/templates');
        return;
      }
      if (action === 'clone' || creating) {
        if (typeof data?.id !== 'string') {
          setMessage({ kind: 'error', text: 'Operacja nie powiodła się.' });
          return;
        }
        // Po zapisie szkicu nie ma już niezapisanych zmian - bez tego ostrzeżenie zatrzymałoby przejście.
        setSaved(values);
        router.push(`/dashboard/phishing/templates/${data.id}`);
        return;
      }
      setSaved(values);
      setMessage({ kind: 'success', text: 'Zapisano. Treść została oczyszczona wg allow-listy (zobacz podgląd).' });
      router.refresh();
    } catch {
      setMessage({ kind: 'error', text: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' });
    } finally {
      setBusy(null);
    }
  }

  function handleDelete() {
    if (window.confirm('Usunąć ten szablon? Trwające i zakończone kampanie mają własną kopię treści i nie zostaną naruszone.')) {
      void call('delete');
    }
  }

  // Wyjście linkiem z niezapisanymi zmianami pyta (beforeunload nie obejmuje przejść w aplikacji).
  function guardLeave(event: { preventDefault: () => void }) {
    if (dirty && !window.confirm(UNSAVED_LEAVE)) event.preventDefault();
  }

  const messageBox = message && (
    <p role={message.kind === 'error' ? 'alert' : 'status'} className={`rounded-btn px-3 py-2 text-sm font-semibold ${message.kind === 'error' ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'}`}>
      {message.text}
    </p>
  );

  return (
    <div>
      {/* Nagłówek strony szablonu (D-337) - w edytorze, bo akcje (klonowanie, ostrzeżenie o niezapisanych zmianach) zależą od jego stanu.
          Szkic z generatora (tryb create) ma własny nagłówek strony generatora. Tytuł = zapisana nazwa (po zapisie odświeżana z serwera). */}
      {!creating && (
        <PageHeader
          title={template.name}
          breadcrumbs={readOnly ? TEMPLATE_VIEW_BREADCRUMBS : TEMPLATE_EDIT_BREADCRUMBS}
          badge={readOnly ? <Pill tone="off">Globalny · Tylko do odczytu</Pill> : <Pill tone="acc">Własny</Pill>}
          subtitle={
            readOnly
              ? 'Sklonuj szablon, aby dostosować treść, nadawcę lub lekcję do swojej organizacji'
              : 'Edytuj nadawcę, treść i lekcję - kampanie już utworzone mają własną kopię treści'
          }
          actions={
            <>
              {readOnly && (
                <Button variant="secondary" onClick={() => call('clone')} disabled={busy !== null}>
                  <Copy size={16} aria-hidden="true" />
                  {busy === 'clone' ? 'Klonowanie…' : 'Sklonuj szablon'}
                </Button>
              )}
              <Link href={`/dashboard/phishing/campaigns/new?szablon=${encodeURIComponent(template.id)}`} onClick={guardLeave} className={buttonClasses('primary')}>
                <Send size={16} aria-hidden="true" />
                Użyj w kampanii
              </Link>
            </>
          }
        />
      )}
      {/* Błąd klonowania przy przycisku w nagłówku, nie pod długim formularzem. */}
      {readOnly && messageBox && <div className="mb-6">{messageBox}</div>}
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        <Card>
          <CardHeader title="Nadawca i temat" />
          <div className="space-y-4 p-5">
            <div>
              <label htmlFor="name" className="mb-1 block text-sm font-medium text-ink-2">Nazwa szablonu</label>
              <input id="name" className={INPUT} value={values.name} disabled={readOnly} onChange={(e) => set('name', e.target.value)} />
            </div>
            <div>
              <label htmlFor="senderName" className="mb-1 block text-sm font-medium text-ink-2">Nazwa wyświetlana nadawcy</label>
              <input id="senderName" className={INPUT} value={values.senderName} disabled={readOnly} onChange={(e) => set('senderName', e.target.value)} />
            </div>
            <div>
              <label htmlFor="senderLocalPart" className="mb-1 block text-sm font-medium text-ink-2">Adres nadawcy</label>
              <div className="flex items-center gap-2">
                <input id="senderLocalPart" aria-describedby="senderLocalPart-hint" className={INPUT} value={values.senderLocalPart} disabled={readOnly} spellCheck={false} autoComplete="off" onChange={(e) => set('senderLocalPart', e.target.value)} />
                <span className="shrink-0 text-sm font-semibold text-muted">@{domain ?? '(domena nieskonfigurowana)'}</span>
              </div>
              <p id="senderLocalPart-hint" className="mt-1 text-xs text-muted">
                Adres nadawcy zawsze należy do naszej domeny symulacji; zmieniasz tylko jego część przed znakiem @.
              </p>
            </div>
            <div>
              <label htmlFor="subject" className="mb-1 block text-sm font-medium text-ink-2">Temat</label>
              <input id="subject" className={INPUT} value={values.subject} disabled={readOnly} onChange={(e) => set('subject', e.target.value)} />
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Treść maila (HTML)" />
          <div className="space-y-2 p-5">
            <label htmlFor="bodyHtml" className="sr-only">Treść maila</label>
            <textarea id="bodyHtml" rows={10} className={TEXTAREA} value={values.bodyHtml} disabled={readOnly} onChange={(e) => set('bodyHtml', e.target.value)} />
            <p className="text-xs text-muted">
              Dozwolone tagi formatujące. Jedyny dozwolony link to <code>{'{{trackingLink}}'}</code> (np.{' '}
              <code>{'<a href="{{trackingLink}}">Kliknij</a>'}</code>); inne linki, obrazy i skrypty są usuwane.
            </p>
            {preview && !preview.hasTrackingLink && (
              <p role="alert" className="text-xs font-semibold text-danger">Treść nie zawiera linku {'{{trackingLink}}'} - zapis zostanie odrzucony.</p>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title={'Lekcja ("To była symulacja")'} />
          <div className="p-5">
            <label htmlFor="lessonHtml" className="sr-only">Treść lekcji</label>
            <textarea id="lessonHtml" rows={8} className={TEXTAREA} value={values.lessonHtml} disabled={readOnly} onChange={(e) => set('lessonHtml', e.target.value)} />
            <p className="mt-2 text-xs text-muted">Bez linków. Wyświetlana pracownikowi po kliknięciu.</p>
          </div>
        </Card>

        {!readOnly && messageBox}
        <div className="flex flex-wrap gap-3">
          {/* Szablon globalny: klonowanie i „Użyj w kampanii” w nagłówku (D-337); tu tylko powrót do listy. */}
          {!readOnly && (
            <>
              <Button onClick={() => call('save')} disabled={busy !== null}>
                {busy === 'save' ? 'Zapisywanie…' : creating ? 'Zapisz jako szablon' : 'Zapisz'}
              </Button>
              {/* Usunięcie jest nieodwracalne - czerwony wariant jak przy anulowaniu kampanii (B-190). */}
              {!creating && (
                <Button variant="danger" onClick={handleDelete} disabled={busy !== null}>Usuń szablon</Button>
              )}
            </>
          )}
          <Link
            href="/dashboard/phishing/templates"
            onClick={guardLeave}
            className="inline-flex h-10 items-center text-sm font-semibold text-accent-ink hover:underline"
          >
            Wróć do listy
          </Link>
          {dirty && (
            <span role="status" className="inline-flex h-10 items-center text-sm font-semibold text-warning-ink">
              Niezapisane zmiany
            </span>
          )}
        </div>
      </div>

      <div className="space-y-6">
        {/* Kotwica „Podgląd” z galerii szablonów (D-295). */}
        <Card id="podglad" className="scroll-mt-6">
          <CardHeader title="Podgląd maila (po sanityzacji)" />
          <div className="p-5">
            {/* Kartka maila (D-337): nagłówek z nadawcą i tematem na stonowanym pasku, pod nim treść - jak w kliencie poczty. */}
            <div className="overflow-hidden rounded-card border border-border">
              <p className="break-words border-b border-border bg-raised px-4 py-3 text-sm text-muted">
                <strong className="text-ink">
                  <bdi>{values.senderName}</bdi>
                </strong>{' '}
                <span className="break-all">&lt;{values.senderLocalPart}@{domain ?? '...'}&gt;</span>
                <br />
                Temat:{' '}
                <strong className="text-ink">
                  <bdi>{values.subject}</bdi>
                </strong>
              </p>
              {preview ? (
                <PreviewFrame title="Podgląd treści maila" html={preview.bodyHtml ?? ''} className="h-64" />
              ) : (
                <p className="px-4 py-6 text-sm text-muted">{previewPlaceholder}</p>
              )}
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title={'Podgląd lekcji ("To była symulacja")'} />
          <div className="p-5">
            {preview ? (
              <PreviewFrame title="Podgląd lekcji" html={preview.lessonHtml ?? ''} background={LESSON_BG} className="h-56 rounded-card" />
            ) : (
              <p className="text-sm text-muted">{previewPlaceholder}</p>
            )}
          </div>
        </Card>
        {!readOnly && !creating && (
          <Card>
            <CardHeader title="Historia zmian" />
            <div className="p-5">
              {edits.length === 0 ? (
                <p className="text-sm text-muted">Brak zmian.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {edits.map((edit) => (
                    <li key={edit.id}>
                      <span className="font-semibold">{ACTION_LABEL[edit.action]}</span> - {edit.actorEmail},{' '}
                      {formatDateTime(edit.createdAt)}
                      {edit.changedFields.length > 0 && (
                        <span className="text-muted"> ({edit.changedFields.map((field) => FIELD_LABELS[field] ?? field).join(', ')})</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
    </div>
  );
}
