'use client';

import { useEffect, useRef, useState } from 'react';
import { achievementImage, type PinnedAchievement } from '@/lib/gamification-types';

/**
 * Przypięte osiągnięcia przy nazwisku (ranking, nagłówek profilu; D-112): do 3 miniatur 24 px. Nazwa w podpowiedzi (`title`,
 * najechanie myszą) i w nazwie dostępnej; na ekranie dotykowym stuknięcie pokazuje nazwę w dymku (ponowne stuknięcie, Escape
 * albo stuknięcie obok chowa).
 */
export default function PinnedBadges({ pinned, className = '' }: { pinned: PinnedAchievement[]; className?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const rootRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !rootRef.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const shown = pinned.slice(0, 3);
  if (shown.length === 0) return null;

  return (
    <ul ref={rootRef} className={`inline-flex items-center gap-1 ${className}`} aria-label="Przypięte osiągnięcia" data-testid="pinned-badges">
      {shown.map((badge, index) => {
        const image = achievementImage(badge.icon);
        return (
          <li key={badge.code} className="relative">
            <button
              type="button"
              title={badge.title}
              aria-label={badge.title}
              aria-expanded={open === badge.code}
              onClick={() => setOpen((current) => (current === badge.code ? null : badge.code))}
              className="block h-6 w-6 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
              data-testid="pinned-badge"
            >
              {image && (
                // eslint-disable-next-line @next/next/no-img-element -- statyczna grafika z public/achievements
                <img src={image} alt="" width={24} height={24} className="h-6 w-6 object-contain" />
              )}
            </button>
            {open === badge.code && (
              // Dymek pierwszej odznaki od jej lewej krawędzi (nie wyśrodkowany): odznaki bywają przy lewej krawędzi wąskiej karty (podium
              // na 844 px, D-319) i wyśrodkowany dymek wychodził poza ekran.
              <span
                role="tooltip"
                className={`absolute bottom-full z-20 mb-1 ${index === 0 ? 'left-0' : 'left-1/2 -translate-x-1/2'} w-max whitespace-nowrap rounded-btn border border-border bg-surface px-2 py-1 text-xs font-semibold text-ink shadow-card max-sm:max-w-[9rem] max-sm:whitespace-normal`}
              >
                {badge.title}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
