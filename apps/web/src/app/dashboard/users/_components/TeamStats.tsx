import { Building2, CircleCheck, Mail, Users } from '@/components/icons';
import Pill from '@/components/ui/Pill';
import StatCard, { StatGrid } from '@/components/ui/StatCard';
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

/**
 * Cztery liczby w pasku nad listą Zespół (D-329; pasek zamiast kart D-343): wszyscy, aktywni z udziałem procentowym, oczekujące zaproszenia, działy.
 * Liczby osób z `summary` odpowiedzi listy (cała organizacja, bez filtrów i stronicowania - API); działy z listy działów organizacji.
 * `summary` null = jeszcze nie wczytano (kreska zamiast liczby).
 */
export default function TeamStats({ summary, departments }: { summary: UsersSummary | null; departments: readonly DepartmentOption[] | null }) {
  const share = summary ? activeShare(summary) : null;
  const preview = departments ? departmentsPreview(departments) : '';
  return (
    <StatGrid label="Podsumowanie zespołu">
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
    </StatGrid>
  );
}
