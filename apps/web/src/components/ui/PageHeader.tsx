import type { ReactNode } from 'react';

// Nagłówek strony: H1 40/800 od lg (D-257; 24-28 px na węższych ekranach) + podtytuł + akcje po prawej.
export default function PageHeader({
  title,
  subtitle,
  actions,
  compact = false,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Dashboard (przebudowa 2026-12-07): od lg tytuł 34 px z podtytułem w tym samym wierszu, mniejszy odstęp - Przegląd mieści się na ekranie. */
  compact?: boolean;
}) {
  return (
    <div className={`flex flex-wrap items-end justify-between gap-3 print:mb-4 ${compact ? 'mb-3' : 'mb-6'}`}>
      <div className={compact ? 'lg:flex lg:items-baseline lg:gap-4' : ''}>
        <h1 className={`text-[24px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[28px] ${compact ? 'lg:text-[34px]' : 'lg:text-[40px]'}`}>{title}</h1>
        {subtitle && <div className={`mt-1 text-muted ${compact ? 'lg:mt-0 lg:text-sm' : ''}`}>{subtitle}</div>}
      </div>
      {/* Poniżej sm akcje zajmują pełną szerokość i każdy przycisk rośnie do równego udziału (flex-1) - od sm
          wracają do naturalnej szerokości (flex-none), jak dziś. */}
      {actions && <div className="flex w-full flex-wrap gap-2.5 print:hidden sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">{actions}</div>}
    </div>
  );
}
