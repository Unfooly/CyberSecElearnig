'use client';

import { useEffect, useRef, type ReactNode } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Wspólne okno dialogowe panelu (B-190 pkt c, D-223): fokus wchodzi do okna (pierwsze pole) i nie wychodzi z niego Tabem, po zamknięciu
// wraca na element, który okno otworzył; Escape zamyka (klik w tło tylko z `closeOnBackdrop`); strona pod spodem się nie przewija. Wcześniej każde okno
// (zaproszenie, edycja, import) miało tylko własny Escape - fokus zostawał na przycisku za tłem.
// `layout="sheet"`: poniżej sm arkusz od dołu na całą szerokość (jak dotychczasowe okna zaproszenia i edycji), od sm karta na środku.
export default function Modal({
  labelledBy,
  describedBy,
  onClose,
  children,
  layout = 'sheet',
  panelClassName = 'sm:max-w-sm',
  closeOnBackdrop = false,
  surface = 'card',
}: {
  labelledBy: string;
  /** Opcjonalny opis okna (id elementu z tekstem pomocy) - `aria-describedby` dialogu. */
  describedBy?: string;
  onClose: () => void;
  children: ReactNode;
  layout?: 'sheet' | 'center';
  panelClassName?: string;
  // Domyślnie wyłączone: okna z formularzem (zaproszenie, edycja, podgląd importu) traciłyby wpisane dane po przypadkowym kliknięciu
  // w tło - na telefonie tło nad arkuszem łatwo trafić kciukiem. Włączać tylko w oknach bez danych do utracenia.
  closeOnBackdrop?: boolean;
  /** `plain` (D-314): jednolite tło powierzchni bez połysku karty (`card-surface`) - okna formularzy w stylu Linear. */
  surface?: 'card' | 'plain';
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel)?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(event: KeyboardEvent) {
      // Escape obsłużony już niżej (np. zamyka potwierdzenie wewnątrz okna) albo w trakcie kompozycji IME - nie zamyka całego okna.
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const firstItem = focusable[0];
      const lastItem = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === firstItem || !panel.contains(active))) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && (active === lastItem || !panel.contains(active))) {
        event.preventDefault();
        firstItem.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previous && document.contains(previous)) previous.focus();
    };
  }, []);

  const sheet = layout === 'sheet';
  return (
    <div
      className={`fixed inset-0 z-50 flex justify-center overscroll-contain bg-black/40 dark:bg-black/70 ${sheet ? 'items-end p-0 sm:items-center sm:p-4' : 'items-center p-4'}`}
      // Klik w samo tło (nie w panel) zamyka - mousedown, żeby zaznaczanie tekstu w polu z puszczeniem myszy na tle nie zamykało okna.
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onCloseRef.current();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        className={`${surface === 'card' ? 'card-surface ' : ''}max-h-[92dvh] w-full overflow-y-auto overscroll-contain border border-border bg-surface p-6 shadow-card focus:outline-none ${
          sheet ? 'rounded-t-card sm:rounded-card' : 'rounded-card'
        } ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
}
