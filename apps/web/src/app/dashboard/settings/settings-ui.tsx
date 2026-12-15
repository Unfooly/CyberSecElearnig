'use client';

import type { ReactNode } from 'react';
import type { IconComponent } from '@/components/icons';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Modal from '@/components/ui/Modal';
import Switch from '@/components/ui/Switch';

// Wspólne elementy ustawień (D-291; zakładki pod tytułem D-314; układ dwukolumnowy D-318 - jak Stripe/Linear): sekcja z opisem po lewej
// i kartą po prawej, wiersz przełącznika (cały wiersz to jeden cel kliknięcia, przełącznik po prawej), pole, stopka karty „Anuluj / Zapisz
// zmiany” po prawej, okno potwierdzenia. Kolory wyłącznie z tokenów; bez kart w kartach i wersalików.

/**
 * Pola edytowalne ustawień (D-318): lżejsza ramka (`ink/20` ~ zinc-300 w jasnym motywie) zamiast `border-strong`, fokus - ramka w kolorze
 * akcentu i delikatna poświata. Świadomie poniżej 3:1 dla samej ramki (zlecenie właściciela, D-318); pole wyróżnia tło `field`, etykieta i
 * fokus. Select ma jawne tło i kolor tekstu (natywna lista w ciemnym motywie). Pola `readonly` - reguła w globals.css (D-316).
 */
export const FIELD_CLASS =
  'h-11 w-full min-w-0 rounded-btn border border-ink/20 bg-field px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 aria-[invalid=true]:border-danger';

export type IconType = IconComponent;

/**
 * Sekcja ustawień (D-318): od `lg` dwie kolumny (4/12 - ikona, tytuł i opis; 8/12 - karta z treścią), niżej jedna pod drugą. Sekcje
 * rozdziela linia rodzica (`divide-y`). Treść karty z marginesem (`flush` - bez, np. tabela od krawędzi do krawędzi), opcjonalna stopka
 * (`footer` - np. `SettingsFooter`), `action` - element pod opisem (np. przycisk pobierania), `titleAddon` - obok tytułu (np. dymek „i”).
 * `id` na całej sekcji (kotwice, testy), tytuł ma `${id}-tytul`.
 */
export function SettingsSection({
  icon: Icon,
  title,
  description,
  action,
  titleAddon,
  children,
  footer,
  id,
  flush = false,
  headingLevel = 3,
  region = false,
}: {
  icon: IconType;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  titleAddon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  id: string;
  flush?: boolean;
  headingLevel?: 2 | 3;
  /** Punkt orientacyjny z nazwą tytułu (np. „Historia zmian” poza sekcją zakładki). Zwykłe sekcje bez niego - mniej szumu dla czytnika. */
  region?: boolean;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div
      id={id}
      data-settings-section
      role={region ? 'region' : undefined}
      aria-labelledby={region ? `${id}-tytul` : undefined}
      className="grid grid-cols-1 gap-x-8 gap-y-4 py-8 first:pt-0 lg:grid-cols-12"
    >
      <div className="min-w-0 lg:col-span-4">
        {/* D-343 etap 2: mała ikona w linii tytułu zamiast osobnego kafelka z ramką nad tytułem. */}
        {/* `items-start` + przesunięcie ikony: przy tytule w dwóch liniach ikona stoi przy pierwszej, nie pośrodku. */}
        <div className="flex items-start gap-2">
          <Icon className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <Heading id={`${id}-tytul`} className="text-base font-semibold text-ink">
            {title}
          </Heading>
          {titleAddon}
        </div>
        {description && <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>}
        {action && <div className="mt-3">{action}</div>}
      </div>
      {/* `self-start`: karta ma wysokość swojej treści, nie lewej kolumny (krótka karta „Brak wpisów” obok dłuższego opisu). */}
      <Card className="min-w-0 lg:col-span-8 lg:self-start">
        <div className={flush ? '' : 'px-5 py-5 sm:px-6'}>{children}</div>
        {footer}
      </Card>
    </div>
  );
}

/** Pasek u dołu karty (ramka u góry, szare tło, treść po prawej) - stopka zapisu albo akcja karty. */
export function CardFooterBar({ children, sticky = false }: { children: ReactNode; sticky?: boolean }) {
  return (
    <div
      className={`rounded-b-card border-t border-border bg-raised/50 px-5 py-4 sm:px-6 ${
        // Telefon: przyklejona do dołu ekranu, póki karta jest w widoku (margines na pasek gestów: safe-area).
        // Półprzezroczyste tło (D-320) tylko poza telefonem - przyklejony pasek nad polami musi być kryjący.
        sticky ? 'max-md:sticky max-md:bottom-0 max-md:z-10 max-md:bg-surface max-md:pb-[calc(14px+env(safe-area-inset-bottom))]' : ''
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
