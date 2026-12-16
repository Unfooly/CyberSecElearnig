import type { ReactNode } from 'react';

// ok = sukces, warn = zaległe/terminy, acc = akcent/w toku, off = nieaktywne, danger = błąd/nieudane.
export type PillTone = 'ok' | 'warn' | 'acc' | 'off' | 'danger';

// Tekst 12 px na jasnym tle musi mieć kontrast >= 4.5:1 (przegląd UI 2026-11-29): zieleń i bursztyn marki na swoich jasnych tłach
// miały ~3:1, więc tekst pigułki to ich ciemniejsze odcienie (tokeny `*-ink`: #17774F ~5:1, #8A5300 ~6:1, #A8342A ~5.6:1; w ciemnym motywie
// jasne odcienie stanów - D-237, src/lib/theme-contrast.test.ts).
const TONES: Record<PillTone, string> = {
  ok: 'border-success/30 bg-success-soft text-success-ink',
  warn: 'border-warning/30 bg-warning-soft text-warning-ink',
  acc: 'border-accent/30 bg-accent-soft text-accent-ink',
  off: 'border-border bg-raised text-muted',
  danger: 'border-danger/30 bg-danger-soft text-danger-ink',
};

export default function Pill({
  tone = 'off',
  dot = false,
  children,
}: {
  tone?: PillTone;
  dot?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      // D-351: pełne zaokrąglenie jak na makietach podstron z 2026-12-16 (zastępuje prostokąt 6 px z D-314).
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}
    >
      {dot && <span data-pill-dot aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
