'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { FOCUS_RING } from '@/components/ui/Button';

// Objaśnienie metodologii przy tytule karty (przebudowa dashboardu 2026-12-07): drobny druk nie zajmuje miejsca w karcie, tylko otwiera się
// w dymku. Przycisk z aria-expanded (klik, Enter, spacja); Escape, klik poza dymkiem i wyjście fokusem zamykają. `label` - napis
// przycisku („Jak liczymy”) albo, przy `icon`, jego nazwa dla czytnika (widać samo „i”).
export default function InfoTip({
  label,
  icon = false,
  align = icon ? 'left' : 'right',
  children,
}: {
  label: string;
  icon?: boolean;
  /** Którą krawędzią dymek trzyma się przycisku: „i” przy tytule (lewa strona karty) - lewą, link po prawej - prawą. */
  align?: 'left' | 'right';
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        // Fokus wraca na przycisk tylko, gdy był w dymku albo na przycisku - nie zabieramy go z innego miejsca strony.
        if (wrapperRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  return (
    <span
      ref={wrapperRef}
      className="relative inline-flex print:hidden"
      onBlur={(event) => {
        // Tab poza przycisk/dymek zamyka dymek (dwa dymki otwarte z klawiatury się nie nakładają).
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={
          icon
            ? `flex h-6 w-6 items-center justify-center rounded-full text-muted hover:text-ink [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9 ${FOCUS_RING}`
            : `rounded text-[13px] font-bold text-accent-ink hover:underline ${FOCUS_RING}`
        }
      >
        {icon ? (
          <>
            <Info size={15} strokeWidth={2.2} aria-hidden="true" />
            <span className="sr-only">{label}</span>
          </>
        ) : (
          label
        )}
      </button>
      <span
        id={panelId}
        hidden={!open}
        // tabIndex=-1: klik w treść dymka (zaznaczanie, kopiowanie) przenosi fokus do środka, więc onBlur wrappera go nie zamyka.
        tabIndex={-1}
        className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} top-full z-30 mt-2 w-[min(22rem,80vw)] rounded-btn border border-border bg-surface p-3.5 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-ink-2 shadow-card focus:outline-none`}
      >
        {children}
      </span>
    </span>
  );
}
