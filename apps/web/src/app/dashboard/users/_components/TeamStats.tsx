import type { ReactNode } from 'react';
import { Building2, CircleCheck, Mail, Users, type IconComponent } from '@/components/icons';
import Pill from '@/components/ui/Pill';
import { formatPercent } from '@/lib/dashboard-format';
import type { DepartmentOption, UsersSummary } from '@/lib/users-types';

/** Ile nazw działów pokazać pod liczbą - reszta jako „+N”. */
const DEPARTMENT_PREVIEW = 5;

/** Udział aktywnych w procentach z jedną cyfrą po przecinku (93,2%); null przy pustej organizacji. */
export function activeShare(summary: UsersSummary): number | null {
  return summary.total > 0 ? Math.round((summary.active / summary.total) * 1000) / 10 : null;
}

/** „Zarząd, IT, Sprzedaż, HR, Obsługa +2” - podgląd nazw działów w kolejności z API. */
export function departmentsPreview(departments: readonly DepartmentOption[]): string {
  const shown = departments.slice(0, DEPARTMENT_PREVIEW).map((department) => department.name);
  const rest = departments.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} +${rest}` : shown.join(', ');
}

function StatCard({ label, icon: Icon, value, badge, detail }: { label: string; icon: IconComponent; value: number | null; badge?: ReactNode; detail?: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="card-surface flex min-h-[112px] min-w-0 flex-col rounded-card border border-border bg-surface p-4 shadow-card sm:min-h-[124px] sm:p-5">
      <p className="flex items-start justify-between gap-3 text-[13px] leading-snug text-muted">
        <span className="min-w-0">{label}</span>
        <Icon size={18} aria-hidden="true" className="shrink-0 text-muted" />
      </p>
      <p className="flex flex-wrap items-center gap-2.5 pt-3">
        <span className="text-[26px] font-bold leading-none tracking-[-0.02em] [font-variant-numeric:tabular-nums]">
          {value ?? (
            <>
              <span aria-hidden="true">–</span>
              <span className="sr-only">brak danych</span>
            </>
          )}
        </span>
        {badge}
      </p>
      {detail && <p className="mt-2.5 line-clamp-2 text-[13px] leading-snug text-muted">{detail}</p>}
    </div>
  );
}

/**
 * Cztery karty nad listą Zespół (D-329, makieta „new desig”): wszyscy, aktywni z udziałem procentowym, oczekujące zaproszenia, działy.
 * Liczby osób z `summary` odpowiedzi listy (cała organizacja, bez filtrów i stronicowania - API); działy z listy działów organizacji.
 * `summary` null = jeszcze nie wczytano (kreska zamiast liczby).
 */
export default function TeamStats({ summary, departments }: { summary: UsersSummary | null; departments: readonly DepartmentOption[] | null }) {
  const share = summary ? activeShare(summary) : null;
  const preview = departments ? departmentsPreview(departments) : '';
  return (
    // Telefon: dwie karty w rzędzie (cztery jedna pod drugą zajmowały cały pierwszy ekran), od lg cztery.
    <section aria-label="Podsumowanie zespołu" className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <StatCard label="Wszyscy pracownicy" icon={Users} value={summary?.total ?? null} detail="W organizacji, także zaproszeni" />
      <StatCard
        label="Aktywni"
        icon={CircleCheck}
        value={summary?.active ?? null}
        badge={
          share !== null && (
            <Pill tone="ok">
              <span className="[font-variant-numeric:tabular-nums]">{formatPercent(share)}</span>
              <span className="sr-only"> wszystkich</span>
            </Pill>
          )
        }
      />
      <StatCard label="Oczekujące zaproszenia" icon={Mail} value={summary?.invited ?? null} />
      <StatCard
        label="Działy"
        icon={Building2}
        value={departments?.length ?? null}
        detail={departments && preview ? <span title={departments.map((department) => department.name).join(', ')}>{preview}</span> : undefined}
      />
    </section>
  );
}
