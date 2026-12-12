'use client';

import Link from 'next/link';
import { FileCheck2, FileSpreadsheet, FileText } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { SummaryPeriodDays } from '@/lib/dashboard-summary-types';
import { periodLabel } from '@/lib/dashboard-format';
import DashCard, { SOFT_BUTTON } from './DashCard';
import { CsvProblemMessage, useOrganizationCsv } from './ReportActions';

// „Materiały i raporty audytowe” (D-314, makieta „new desig” Zgodność): WYŁĄCZNIE materiały, które platforma już generuje - pakiet dowodów
// szkoleń (/dashboard/evidence, PDF przez wydruk), CSV organizacji (/api/dashboard/export, wymaga wyników osobowych) i raport dla zarządu
// (wydruk dashboardu). Bez rozmiarów plików i gotowych archiwalnych raportów z makiety - takich plików backend nie przechowuje.

function Row({ icon: Icon, title, format, children }: { icon: LucideIcon; title: string; format: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-t border-border py-3 first:border-0 first:pt-0">
      <Icon aria-hidden="true" size={18} strokeWidth={1.75} className="shrink-0 text-muted" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-[12.5px] text-muted">{format}</p>
      </div>
      {children}
    </li>
  );
}

export default function AuditMaterialsCard({ days }: { days: SummaryPeriodDays }) {
  const csv = useOrganizationCsv();
  return (
    <DashCard title="Materiały i raporty audytowe" titleId="audit-materials-heading">
      <ul className="flex flex-col">
        <Row icon={FileCheck2} title="Pakiet dowodów szkoleń" format={`PDF (wydruk) · ${periodLabel(days)}`}>
          <Link href={`/dashboard/evidence?days=${days}`} className={SOFT_BUTTON}>
            Otwórz
          </Link>
        </Row>
        <Row icon={FileSpreadsheet} title="Raport organizacji" format="CSV · postęp każdej osoby">
          <button type="button" onClick={() => void csv.download()} disabled={csv.busy} className={`${SOFT_BUTTON} disabled:opacity-50`}>
            Pobierz
          </button>
        </Row>
        <Row icon={FileText} title="Raport dla zarządu" format="PDF (wydruk dashboardu)">
          <button type="button" onClick={() => window.print()} className={SOFT_BUTTON}>
            Drukuj
          </button>
        </Row>
      </ul>
      <CsvProblemMessage problem={csv.problem} className="mt-2" />
    </DashCard>
  );
}
