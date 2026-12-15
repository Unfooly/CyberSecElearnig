'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { FOCUS_RING } from './Button';

/**
 * Dymek „i” (D-298, zasada „bez dopisków”): objaśnienia, progi i uwagi o prywatności zamiast zdań pod tytułami. Przycisk 44 px (koło
 * 20 px), treść pokazuje się po kliknięciu, najechaniu i fokusie; Escape i klik poza zamykają.
 */
export default function InfoTip({ children, label = 'Jak czytać tę kartę', align = 'left' }: { children: ReactNode; label?: string; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const id = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const tipRef = useRef<HTMLSpanElement>(null);
  // Dymek zawsze w całości na ekranie (telefon 390 px, „i” przy prawej krawędzi długiego tytułu): jeden pomiar po otwarciu, przed
  // malowaniem, przesunięcie w poziomie wprost na elemencie (bez stanu), margines 8 px od krawędzi okna.
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!open || !tip) return;
    tip.style.transform = '';
    const rect = tip.getBoundingClientRect();
    const target = Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8));
    if (target !== rect.left) tip.style.transform = `translateX(${target - rect.left}px)`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        // Faza przechwytywania + stopPropagation: Escape zamyka tylko dymek, nie okno/panel, w którym dymek leży.
        event.stopPropagation();
        setOpen(false);
        setPinned(false);
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setPinned(false);
      }
    }
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <span
      ref={rootRef}
      className="relative inline-flex align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => !pinned && setOpen(false)}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        // Treść dymku czytana razem z przyciskiem (czytnik ekranu): jedyne miejsce tych informacji na stronie.
        aria-describedby={open ? id : undefined}
        // Klik (i Enter/Spacja) przypina dymek; klik na przypiętym zamyka. Dymek otwarty fokusem/najechaniem przypina się pierwszym
        // kliknięciem (nie znika spod kursora), więc po Tab + Enter zostaje, a drugie Enter go zamyka.
        onClick={() => {
          if (pinned) {
            setPinned(false);
            setOpen(false);
          } else {
            setPinned(true);
            setOpen(true);
          }
        }}
        onFocus={() => setOpen(true)}
        onBlur={(event) => {
          if (!rootRef.current?.contains(event.relatedTarget as Node | null)) {
            setOpen(false);
            setPinned(false);
          }
        }}
        className={`-m-3 grid h-11 w-11 shrink-0 place-items-center rounded-full ${FOCUS_RING}`}
      >
        <span aria-hidden="true" className="grid h-5 w-5 place-items-center rounded-full border border-border-strong text-[12px] font-semibold italic leading-none text-muted">
          i
        </span>
      </button>
      {open && (
        <span
          ref={tipRef}
          id={id}
          role="tooltip"
          className={`absolute top-full z-40 mt-2 w-[min(320px,calc(100vw-16px))] rounded-card bg-surface p-3 text-left text-[13px] font-normal normal-case leading-snug tracking-normal text-ink shadow-[0_8px_24px_-12px_rgba(22,17,30,0.35)] ring-1 ring-border ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {children}
        </span>
      )}
    </span>
  );
}
