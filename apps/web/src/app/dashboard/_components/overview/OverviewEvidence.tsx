import Card from '@/components/ui/Card';
import { ButtonLink } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import type { DashboardCompliance } from '@/lib/dashboard-standing-types';
import { NORM_BY_CODE } from '../compliance-copy';

// „Dowody dla audytora” w jednym wierszu Przeglądu (przebudowa 2026-12-07): ile osób ma komplet obowiązkowych szkoleń, normy jako znaczniki,
// „Pobierz pakiet”. Szczegóły norm i kierownictwa w zakładce „Dowody dla audytora”.
export default function OverviewEvidence({ compliance }: { compliance: DashboardCompliance | null }) {
  return (
    <Card role="region" aria-labelledby="overview-evidence-heading" className="flex min-w-0 flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <h2 id="overview-evidence-heading" className="text-[15px] font-extrabold">
          Dowody dla audytora
        </h2>
        {compliance === null ? (
          <p role="alert" className="text-[13px] text-muted">
            Nie udało się wczytać danych zgodności. Odśwież stronę za chwilę.
          </p>
        ) : (
          <>
            <p className="text-[13px] text-muted">
              {compliance.scopePeople === 0
                ? 'Pojawi się, gdy w organizacji będą aktywne konta z obowiązkowymi szkoleniami.'
                : `${compliance.covered} z ${compliance.scopePeople} ${plural(compliance.scopePeople, 'osoby', 'osób', 'osób')} ma komplet obowiązkowych szkoleń${
                    compliance.rate !== null ? ` (${compliance.rate}%)` : ''
                  }`}
            </p>
            <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Normy">
              {compliance.norms.map((norm) => (
                <li key={norm.code} className="rounded-full border border-border px-2.5 py-0.5 text-xs font-semibold">
                  {NORM_BY_CODE[norm.code].name}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <ButtonLink href="/dashboard/evidence" variant="secondary" size="sm" className="self-start sm:self-center">
        Pobierz pakiet
      </ButtonLink>
    </Card>
  );
}
