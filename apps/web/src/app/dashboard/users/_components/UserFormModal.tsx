'use client';

import type { ReactNode } from 'react';
import Modal from '@/components/ui/Modal';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import Switch from '@/components/ui/Switch';

// Wspólny układ okien „Zaproś pracownika” i „Edytuj pracownika” (D-314, makiety w „new desig/”): szersze okno (max-w-xl) na jednolitym
// tle z ramką, nagłówek z podtytułem i przyciskiem „×”, pola w dwóch kolumnach, stopka oddzielona linią (Anuluj obrysowany, akcja
// główna fioletowa - jedyny fiolet w oknie). Logika formularzy (pola, walidacja, wywołania API) zostaje w samych oknach.

export const FIELD_CLASS =
  'h-10 w-full rounded-btn border border-border-strong bg-surface px-3 text-sm font-normal focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40';

export function FieldLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink-2">
      {children}
    </label>
  );
}

export function UserFormModal({
  titleId,
  title,
  subtitle,
  onClose,
  children,
}: {
  titleId: string;
  title: string;
  subtitle: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const subtitleId = `${titleId}-subtitle`;
  return (
    // Wspólne okno (D-223): pułapka i powrót fokusu, Escape (klik w tło nie zamyka - formularz); poniżej sm arkusz od dołu.
    <Modal labelledBy={titleId} describedBy={subtitleId} onClose={onClose} panelClassName="relative sm:max-w-xl" surface="plain">
      <div className="-mx-6 -mt-6 mb-5 border-b border-border py-5 pl-6 pr-14">
        <h2 id={titleId} className="text-lg font-semibold tracking-[-0.01em] text-ink">
          {title}
        </h2>
        <p id={subtitleId} className="mt-1 break-words text-sm text-muted">
          {subtitle}
        </p>
      </div>
      {children}
      {/* „×” na końcu DOM (widoczny w prawym górnym rogu): okno ustawia fokus na pierwszym elemencie, więc fokus trafia w pierwsze pole. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Zamknij"
        className={`absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-btn text-muted hover:bg-hover hover:text-ink ${FOCUS_RING}`}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </Modal>
  );
}

/** Dwie kolumny od sm (Imię | Nazwisko, Dział | Rola); na telefonie jedna. */
export function FieldRow({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>;
}

/** Kierownictwo (D-241): osoba objęta szkoleniem kierownictwa z NIS2 - liczona w grupie ryzyka i w karcie zgodności. */
export function ManagementBox({ id, checked, onChange }: { id: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-card border border-border bg-raised/40 p-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-sm font-medium text-ink-2">
          Kierownictwo (organ zarządzający - szkolenia NIS2)
        </label>
        <p id={`${id}-help`} className="mt-1 text-xs text-muted">
          Zaznacz członków zarządu i osoby kierujące firmą. Dashboard pokaże, czy ukończyli ścieżkę NIS2 dla zarządu (wskazujesz ją w Przypisaniach).
        </p>
      </div>
      <Switch id={id} checked={checked} onChange={(event) => onChange(event.target.checked)} aria-describedby={`${id}-help`} className="mt-0.5" />
    </div>
  );
}

export function UserFormFooter({ onCancel, isSubmitting, submitLabel, submittingLabel }: { onCancel: () => void; isSubmitting: boolean; submitLabel: string; submittingLabel: string }) {
  return (
    <div className="-mx-6 mt-6 flex flex-wrap gap-2 border-t border-border px-6 pt-4 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
      <Button type="button" variant="secondary" onClick={onCancel}>
        Anuluj
      </Button>
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? submittingLabel : submitLabel}
      </Button>
    </div>
  );
}
