'use client';

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Modal from '@/components/ui/Modal';
import Switch from '@/components/ui/Switch';

// Wspólne elementy ustawień (D-291; układ D-314: zakładki pod tytułem, każda część w osobnej karcie z ramką 1 px, nagłówkiem z małą ikoną
// i jednym zdaniem opisu): karta, wiersz przełącznika (cały wiersz to jeden cel kliknięcia, przełącznik po prawej), pole, stopka karty
// „Anuluj / Zapisz zmiany” po prawej, okno potwierdzenia. Kolory wyłącznie z tokenów; bez kart w kartach i wersalików.

/** Tło i obwódka pól formularza (obwódka >= 3:1 do tła - D-290). Select ma jawne tło i kolor tekstu (natywna lista w ciemnym motywie). */
export const FIELD_CLASS = `h-11 w-full min-w-0 rounded-btn border border-border-strong bg-field px-3.5 text-[15px] text-ink ${FOCUS_RING} aria-[invalid=true]:border-danger`;

export type IconType = LucideIcon;

/**
 * Karta ustawień: nagłówek (ikona, tytuł h3, opis), treść, opcjonalna stopka (`footer` - np. `SettingsFooter`). `flush` - treść bez
 * wewnętrznego marginesu (tabela od krawędzi do krawędzi). `action` - element po prawej w nagłówku (np. przycisk pobierania).
 */
export function SettingsCard({
  icon: Icon,
  title,
  description,
  action,
  children,
  footer,
  id,
  flush = false,
}: {
  icon: IconType;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  id: string;
  flush?: boolean;
}) {
  return (
    <Card id={id}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-3 border-b border-border px-5 py-4 sm:px-6">
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-raised text-muted">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 basis-[200px]">
          <h3 id={`${id}-tytul`} className="text-[15px] font-semibold leading-8">
            {title}
          </h3>
          {description && <p className="text-[13px] text-muted">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className={flush ? '' : 'px-5 py-5 sm:px-6'}>{children}</div>
      {footer}
    </Card>
  );
}

/** Pasek u dołu karty (ramka u góry, treść po prawej) - stopka zapisu albo akcja karty. */
export function CardFooterBar({ children, sticky = false }: { children: ReactNode; sticky?: boolean }) {
  return (
    <div
      className={`rounded-b-card border-t border-border bg-surface px-5 py-3.5 sm:px-6 ${
        // Telefon: przyklejona do dołu ekranu, póki karta jest w widoku (margines na pasek gestów: safe-area).
        sticky ? 'max-md:sticky max-md:bottom-0 max-md:z-10 max-md:pb-[calc(14px+env(safe-area-inset-bottom))]' : ''
      }`}
    >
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

/** Lista wierszy z przełącznikami (separator między wierszami). */
export function SwitchList({ children }: { children: ReactNode }) {
  return <div className="-my-1 divide-y divide-border">{children}</div>;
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
    <div className="py-3.5">
      {/* Cały wiersz jest etykietą przełącznika - klik w tekst też przełącza. Nazwa dostępna = sam tytuł (aria-labelledby), opis osobno. */}
      <label htmlFor={id} className={`flex min-h-[44px] items-center gap-6 ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
        <span className="min-w-0 flex-1">
          <span id={`${id}-tytul`} className="block text-[14.5px] font-medium">
            {label}
          </span>
          <span id={`${id}-opis`} className="mt-0.5 block text-[13px] text-muted [overflow-wrap:anywhere]">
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
 * Stopka zapisu w karcie: „Zapisz zmiany” zawsze aktywne (bez zmian - komunikat „Brak zmian do zapisania”, bez żądania), „Anuluj” tylko
 * przy niezapisanych zmianach. Przyciski po prawej, komunikat po lewej; na telefonie przyklejona do dołu ekranu, przyciski na całą szerokość.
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
    <CardFooterBar sticky>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <LiveRegion message={message} className="max-md:empty:min-h-0" />
        {/* Kolejność w DOM = kolejność na ekranie („Anuluj”, „Zapisz zmiany”). Grupa wyrównana do prawej, więc „Zapisz zmiany” nie
            przeskakuje, gdy po lewej pojawia się „Anuluj”. */}
        <div className="flex gap-2.5 max-md:[&>*]:flex-1 md:justify-end md:[&>*]:min-w-[120px]">
          {dirty && (
            <Button variant="secondary" onClick={onCancel} disabled={saving}>
              Anuluj
            </Button>
          )}
          <Button onClick={onSave} aria-disabled={saving} aria-busy={saving}>
            {saving ? (
              <>
                <Spinner />
                Zapisywanie…
              </>
            ) : (
              'Zapisz zmiany'
            )}
          </Button>
        </div>
      </div>
    </CardFooterBar>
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
