'use client';

import type { ReactNode } from 'react';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Switch from '@/components/ui/Switch';

// Wspólne elementy ustawień (D-291, układ D-304: karta sekcji + osobna karta historii): podsekcja (h3 + jedno zdanie), wiersz przełącznika
// (cały wiersz to jeden cel kliknięcia), pole, stopka „Zapisz / Anuluj”, okno potwierdzenia. Kolory wyłącznie z tokenów; bez kart w kartach
// (karta sekcji nie zawiera kolejnych kart), ikon i wersalików.

/** Tło i obwódka pól formularza (obwódka >= 3:1 do tła - D-290). Select ma jawne tło i kolor tekstu (natywna lista w ciemnym motywie). */
export const FIELD_CLASS = `h-11 w-full min-w-0 rounded-btn border border-border-strong bg-field px-3.5 text-[15px] text-ink ${FOCUS_RING} aria-[invalid=true]:border-danger`;

// Bez podtytułu pod nagłówkiem sekcji (D-313: minimum tekstu) - `description` tylko tam, gdzie naprawdę coś wyjaśnia.
export function Subsection({ title, description, children, id }: { title: string; description?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <div className="mt-7" id={id}>
      <h3 className={`text-[16.5px] font-bold ${description ? '' : 'mb-3.5'}`}>{title}</h3>
      {description && <p className="mb-3.5 mt-0.5 text-[13px] text-muted">{description}</p>}
      {children}
    </div>
  );
}

export function FieldError({ id, message }: { id: string; message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-[13px] font-semibold text-danger">
      {message}
    </p>
  );
}

export function SwitchRow({
  id,
  label,
  description,
  checked,
  onChange,
  disabled,
  error,
  name,
}: {
  id: string;
  label: string;
  description: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  error?: string | null;
  name: string;
}) {
  const errorId = `${id}-blad`;
  return (
    <div className="mb-2.5">
      {/* Cały wiersz jest etykietą przełącznika - klik w tekst też przełącza. Nazwa dostępna = sam tytuł (aria-labelledby), opis osobno. */}
      <label
        htmlFor={id}
        className={`flex min-h-[44px] items-center gap-6 rounded-[12px] bg-raised px-[18px] py-4 ${
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-field'
        }`}
      >
        <span className="min-w-0 flex-1">
          <span id={`${id}-tytul`} className="block text-[15px] font-semibold">
            {label}
          </span>
          <span id={`${id}-opis`} className="block text-[13.5px] text-muted [overflow-wrap:anywhere]">
            {description}
          </span>
        </span>
        <Switch
          id={id}
          name={name}
          checked={checked}
          disabled={disabled}
          aria-labelledby={`${id}-tytul`}
          aria-describedby={error ? `${id}-opis ${errorId}` : `${id}-opis`}
          aria-invalid={error ? true : undefined}
          onChange={(event) => onChange(event.target.checked)}
        />
      </label>
      <FieldError id={errorId} message={error} />
    </div>
  );
}

export function Spinner() {
  return <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" />;
}

export type LiveMessage = { kind: 'success' | 'info' | 'error'; text: string } | null;

const LIVE_CLASS: Record<'success' | 'info' | 'error', string> = {
  success: 'text-success',
  info: 'text-muted',
  error: 'text-danger',
};

/** Stały region aria-live (czytnik ogłasza zmianę tekstu; region wstawiany razem z treścią bywa pomijany). */
export function LiveRegion({ message, className = '' }: { message: LiveMessage; className?: string }) {
  return (
    <p role="status" aria-live="polite" className={`min-h-[20px] text-[13.5px] font-semibold ${message ? LIVE_CLASS[message.kind] : ''} ${className}`}>
      {message?.text ?? ''}
    </p>
  );
}

/**
 * Stopka sekcji: „Zapisz” zawsze aktywne (bez zmian - komunikat „Brak zmian do zapisania”, bez żądania), „Anuluj” tylko przy niezapisanych
 * zmianach. Na telefonie przyklejona do dołu ekranu z przyciskami na całą szerokość (margines na pasek gestów: safe-area).
 */
export function SettingsFooter({
  dirty,
  saving,
  message,
  onSave,
  onCancel,
}: {
  dirty: boolean;
  saving: boolean;
  message: LiveMessage;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    // Makieta „ustawienia” (D-304): „Zapisz” pod polami, po lewej, w karcie sekcji; na telefonie przyklejona stopka jak dotąd.
    <div className="mt-8 bg-surface max-md:sticky max-md:bottom-0 max-md:z-10 max-md:-mx-4 max-md:border-t max-md:border-border max-md:px-4 max-md:pb-[calc(12px+env(safe-area-inset-bottom))] max-md:pt-4 sm:max-md:-mx-8 sm:max-md:px-8">
      {/* Kolejność w DOM = kolejność na ekranie; „Zapisz” pierwszy, żeby nie przeskakiwał, gdy po zmianie pojawia się „Anuluj”. */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex gap-2.5 max-md:[&>*]:flex-1 md:[&>*]:min-w-[140px]">
          <Button onClick={onSave} aria-disabled={saving} aria-busy={saving}>
            {saving ? (
              <>
                <Spinner />
                Zapisywanie…
              </>
            ) : (
              'Zapisz'
            )}
          </Button>
          {dirty && (
            <Button variant="secondary" onClick={onCancel} disabled={saving}>
              Anuluj
            </Button>
          )}
        </div>
        <LiveRegion message={message} />
      </div>
    </div>
  );
}

/** Okno potwierdzenia: bezpieczna opcja pierwsza w kolejności (to ona dostaje fokus po otwarciu), akcja druga. */
export function ConfirmDialog({
  id,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Anuluj',
  confirmVariant = 'primary',
  busy,
  onConfirm,
  onCancel,
}: {
  id: string;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  confirmVariant?: 'primary' | 'danger';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal labelledBy={`${id}-tytul`} describedBy={`${id}-opis`} onClose={busy ? () => undefined : onCancel} panelClassName="sm:max-w-md">
      <h2 id={`${id}-tytul`} className="text-lg font-bold">
        {title}
      </h2>
      <div id={`${id}-opis`} className="mt-2 space-y-2 text-sm text-muted">
        {children}
      </div>
      <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button variant={confirmVariant} onClick={busy ? undefined : onConfirm} aria-disabled={busy} aria-busy={busy}>
          {busy ? (
            <>
              <Spinner />
              Chwileczkę…
            </>
          ) : (
            confirmLabel
          )}
        </Button>
      </div>
    </Modal>
  );
}
