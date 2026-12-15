'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Download } from '@/components/icons';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import { periodLabel } from '@/lib/dashboard-format';
import DashCard, { SOFT_BUTTON } from './DashCard';
import { CsvProblemMessage, useOrganizationCsv } from './ReportActions';

// „Materiały i raporty audytowe” (D-314, makieta „new desig” Zgodność 1:1): WYŁĄCZNIE materiały, które platforma już generuje - pakiet
// dowodów szkoleń (/dashboard/evidence, PDF przez wydruk), CSV organizacji (/api/dashboard/export, wymaga wyników osobowych) i raport dla
// zarządu (wydruk dashboardu). Wiersz jak na makiecie: tytuł, pod nim szary format, po prawej neutralny przycisk z ikoną. Bez rozmiarów
// plików i gotowych archiwalnych raportów z makiety - takich plików backend nie przechowuje.

function Row({ title, format, children }: { title: string; format: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-t border-border py-3.5 first:border-0 first:pt-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-[13px] text-muted">{format}</p>
      </div>
      {children}
    </li>
  );
}

const ICON = { 'aria-hidden': true as const, size: 15, strokeWidth: 2 };

export default function AuditMaterialsCard({ days }: { days: SummaryPeriodDays }) {
  const csv = useOrganizationCsv();
  return (
    <DashCard title="Materiały i raporty audytowe" titleId="audit-materials-heading" subtitle="Dowody szkoleń i raporty do kontroli">
      <ul className="flex flex-col">
        {/* PDF powstaje w oknie wydruku przeglądarki („Zapisz jako PDF”): pakiet na własnej stronie, raport - wydruk dashboardu. Nazwa dla
            czytnika mówi, którego materiału dotyczy przycisk. */}
        <Row title="Pakiet dowodów szkoleń" format={`PDF · ${periodLabel(days)}`}>
          <Link href={`/dashboard/evidence?days=${days}`} aria-label="Pobierz PDF: pakiet dowodów szkoleń" className={`${SOFT_BUTTON} gap-2`}>
            <Download {...ICON} />
            Pobierz PDF
          </Link>
        </Row>
        <Row title="Raport organizacji" format="CSV · postęp każdej osoby">
          <button
            type="button"
            onClick={() => void csv.download()}
            disabled={csv.busy}
            aria-label="Pobierz CSV: raport organizacji"
            className={`${SOFT_BUTTON} gap-2 disabled:opacity-50`}
          >
            <Download {...ICON} />
            Pobierz CSV
          </button>
        </Row>
        <Row title="Raport dla zarządu" format="PDF · podsumowanie dashboardu">
          <button type="button" onClick={() => window.print()} aria-label="Pobierz PDF: raport dla zarządu" className={`${SOFT_BUTTON} gap-2`}>
            <Download {...ICON} />
            Pobierz PDF
          </button>
        </Row>
      </ul>
      <CsvProblemMessage problem={csv.problem} className="mt-2" />
    </DashCard>
  );
}
