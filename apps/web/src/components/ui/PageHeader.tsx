import Link from 'next/link';
import type { ReactNode } from 'react';
import { FOCUS_RING } from './Button';
import InfoTip from './InfoTip';

/** Tytuł strony w panelu (D-298, makiety dashboard-saas): 25 px pogrubiony - także w szkieletach ładowania i nagłówkach bez PageHeader. */
export const PAGE_TITLE = 'text-[25px] font-bold leading-tight tracking-[-0.02em]';

export interface Crumb {
  label: string;
  /** Brak = bieżąca strona (ostatni element, bez linku). */
  href?: string;
}

/**
 * Ujednolicony nagłówek widoku (D-314): breadcrumb nad tytułem, H1, krótki szary podtytuł i akcje po prawej. Breadcrumb i podtytuł są
 * opcjonalne - strona dodaje je przy swojej przebudowie (treść podtytułu ustala strona; bez niego zostaje sam tytuł jak dotąd).
 * Dłuższe objaśnienia, progi i uwagi o prywatności dalej idą do dymka `info`.
 */
export default function PageHeader({
  title,
  info,
  actions,
  breadcrumbs,
  subtitle,
  badge,
  large = false,
}: {
  /** Większy tytuł (`text-3xl`) - widoki z nową skalą typografii (Dashboard D-342, jak Moduły i Osiągnięcia). */
  large?: boolean;
  title: string;
  info?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: readonly Crumb[];
  subtitle?: ReactNode;
  /** Pigułka obok tytułu (np. „Globalny · Tylko do odczytu”, D-337) - poza H1, żeby nie zmieniała nazwy strony. */
  badge?: ReactNode;
}) {
  return (
    <div className="mb-6 print:mb-4">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Ścieżka nawigacji" className="mb-3 print:hidden">
          <ol className="flex flex-wrap items-center gap-1 text-[13px] text-muted">
            {breadcrumbs.map((crumb, index) => {
              const last = index === breadcrumbs.length - 1;
              return (
                <li key={`${crumb.label}-${index}`} className="flex items-center gap-1">
                  {crumb.href && !last ? (
                    <Link href={crumb.href} className={`rounded hover:text-ink ${FOCUS_RING}`}>
                      {crumb.label}
                    </Link>
                  ) : (
                    <span aria-current={last ? 'page' : undefined} className={last ? 'text-ink' : undefined}>
                      {crumb.label}
                    </span>
                  )}
                  {!last && (
                    <span aria-hidden="true" className="px-1 text-muted-2">
                      /
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className={`${large ? 'text-3xl font-bold leading-tight tracking-[-0.02em]' : PAGE_TITLE} min-w-0 break-words`}>{title}</h1>
            {badge}
            {info && (
              <span className="print:hidden">
                <InfoTip label="O tej stronie">{info}</InfoTip>
              </span>
            )}
          </div>
          {subtitle && <p className="mt-1 text-sm leading-relaxed text-muted">{subtitle}</p>}
        </div>
        {/* Poniżej sm akcje zajmują pełną szerokość i każdy przycisk rośnie do równego udziału (flex-1) - od sm
            wracają do naturalnej szerokości (flex-none). */}
        {actions && <div className="flex w-full flex-wrap items-center gap-2.5 print:hidden sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">{actions}</div>}
      </div>
    </div>
  );
}
