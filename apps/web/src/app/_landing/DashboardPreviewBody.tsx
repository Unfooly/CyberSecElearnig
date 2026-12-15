import RiskCard from '../dashboard/_components/RiskCard';
import Recommendations from '../dashboard/_components/Recommendations';
import KpiGrid from '../dashboard/_components/KpiGrid';
import { PREVIEW_ROW, PREVIEW_SPAN_5, PREVIEW_SPAN_7 } from '../dashboard/_components/dashboard-grid';
import { ADMIN_NAV as NAV_ITEMS } from '@/components/shell/nav';
import { DEMO_REPORT_COUNTS, DEMO_RISK, DEMO_SUMMARY, DEMO_TODAY } from '@/lib/dashboard-demo-data';

// Treść podglądu dashboardu (D-258): prawdziwe komponenty panelu na danych demo. Ładowana leniwie (DashboardPreviewLazy) - wykres ryzyka
// ciągnie bibliotekę wykresów (~105 kB gzip), której strona główna nie potrzebuje do pierwszego wyświetlenia.
export default function DashboardPreviewBody() {
  return (
    // Pomniejszenie jak na makiecie (zoom zmienia też szerokość układu, więc karty układają się jak na komputerze).
    <div className="flex gap-3.5 [zoom:0.5] sm:[zoom:0.66] lg:[zoom:0.72]">
      {/* Pasek boczny panelu w miniaturze - te same ikony co w aplikacji. */}
      <div className="hidden w-12 shrink-0 flex-col items-center gap-3 pt-2 md:flex">
        <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-lg font-extrabold">
          u<span className="text-accent">.</span>
        </span>
        {NAV_ITEMS.map((item, index) => {
          const Icon = item.icon;
          return (
            <span
              key={item.href}
              className={`flex h-9 w-9 items-center justify-center rounded-full ${
                index === 0 ? 'bg-accent-solid text-white' : 'border border-border text-muted'
              }`}
            >
              <Icon size={16} strokeWidth={2} />
            </span>
          );
        })}
      </div>
      <div className="min-w-0 flex-1 space-y-4 py-2 pr-1 text-left sm:space-y-5">
        <p className="text-[28px] font-extrabold tracking-[-0.02em] text-ink sm:text-[32px]">Dashboard</p>
        {/* Ta sama kolejność co dashboard (D-258 pkt 6, D-349): cztery liczby, potem ryzyko i „co zrobić”. */}
        <KpiGrid kpis={DEMO_SUMMARY.kpis} reports={DEMO_REPORT_COUNTS} days={DEMO_SUMMARY.periodDays} layout="preview" />
        <div className={PREVIEW_ROW}>
          <div className={PREVIEW_SPAN_7}>
            <RiskCard risk={DEMO_RISK} today={DEMO_TODAY} />
          </div>
          <div className={PREVIEW_SPAN_5}>
            <Recommendations items={DEMO_SUMMARY.recommendations} preview />
          </div>
        </div>
      </div>
    </div>
  );
}
