import type { ReactNode } from 'react';
import InfoTip from './InfoTip';

/** Tytuł strony w panelu (D-298, makiety dashboard-saas): 25 px pogrubiony - także w szkieletach ładowania i nagłówkach bez PageHeader. */
export const PAGE_TITLE = 'text-[25px] font-bold leading-tight tracking-[-0.02em]';

// Nagłówek strony: tytuł + opcjonalny dymek „i” + akcje po prawej. Bez zdania opisu pod tytułem (zasada „bez dopisków”): objaśnienia,
// progi i uwagi o prywatności idą do dymka `info`.
export default function PageHeader({ title, info, actions }: { title: string; info?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:mb-4">
      <div className="flex min-w-0 items-center gap-2">
        <h1 className={PAGE_TITLE}>{title}</h1>
        {info && (
          <span className="print:hidden">
            <InfoTip label="O tej stronie">{info}</InfoTip>
          </span>
        )}
      </div>
      {/* Poniżej sm akcje zajmują pełną szerokość i każdy przycisk rośnie do równego udziału (flex-1) - od sm
          wracają do naturalnej szerokości (flex-none). */}
      {actions && <div className="flex w-full flex-wrap items-center gap-2.5 print:hidden sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">{actions}</div>}
    </div>
  );
}
