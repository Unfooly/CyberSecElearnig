import { notFound } from 'next/navigation';
import { Inbox } from 'lucide-react';
import Topbar from '@/components/Topbar';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import Pill from '@/components/ui/Pill';
import ProgressBar from '@/components/ui/ProgressBar';
import { SearchInput, SelectField } from '@/components/ui/Fields';
import { Table, Td, Th, Tr } from '@/components/ui/Table';
import type { RiskOverview, TrendPoint } from '@/lib/dashboard-types';
import KpiCard from '../../dashboard/_components/KpiCard';
import RiskPanel from '../../dashboard/_components/RiskPanel';
import CompletionTrendChart from '../../dashboard/_components/CompletionTrendChart';
import DepartmentsTable from '../../dashboard/_components/DepartmentsTable';
import ReportActions from '../../dashboard/_components/ReportActions';
import HarnessModal from './HarnessModal';

// Podgląd ciemnego motywu panelu administratora (D-237) bez backendu i logowania - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx`
// istnieje tylko z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). Te same komponenty co /dashboard/** pod data-theme="dark".
// `?modal=1` - otwarte okno z formularzem; `?theme=light` - ten sam widok w jasnym motywie (porównanie).
const RISK: RiskOverview = {
  organization: { people: 48, score: 46, level: 'MEDIUM', trainingScore: 32, phishingScore: 54, drivers: [{ code: 'CLICKS', value: 12.4 }] },
  departments: [
    { kind: 'DEPARTMENT', departmentId: 'f', name: 'Finanse', people: 9, score: 71, level: 'HIGH', trainingScore: 40, phishingScore: 88, drivers: [{ code: 'SUBMITS', value: 11.1 }] },
    { kind: 'DEPARTMENT', departmentId: 's', name: 'Sprzedaż', people: 12, score: 52, level: 'MEDIUM', trainingScore: 45, phishingScore: 58, drivers: [{ code: 'OVERDUE', value: 3 }] },
    { kind: 'DEPARTMENT', departmentId: 'i', name: 'IT', people: 8, score: 12, level: 'LOW', trainingScore: 5, phishingScore: 15, drivers: [] },
  ],
  recommendations: [
    { departmentName: 'Finanse', driver: { code: 'SUBMITS', value: 11.1 } },
    { departmentName: 'Sprzedaż', driver: { code: 'OVERDUE', value: 3 } },
  ],
  history: Array.from({ length: 30 }, (_, index) => {
    const score = Math.round(63 - index * 0.55 + (index % 4));
    return { day: `2026-11-${String(index + 1).padStart(2, '0')}`, score, trainingScore: score, phishingScore: null };
  }),
  minDepartmentSize: 5,
  phishingWindowDays: 90,
};

const TRENDS: TrendPoint[] = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map((month, index) => ({
  month,
  completionRate: [48, 52, 57, 63, 71, 78][index],
  mandatoryTotal: 100,
  mandatoryCompleted: [48, 52, 57, 63, 71, 78][index],
}));

export default function AdminThemeHarnessPage({ searchParams = {} }: { searchParams?: { modal?: string; theme?: string } }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  return (
    <div data-theme={searchParams.theme === 'light' ? undefined : 'dark'} className="min-h-dvh bg-paper text-ink">
      <Topbar userEmail="anna.kowalska@firma.pl" />
      <PageContainer size={1280}>
        <PageHeader title="Dashboard" subtitle="Stan organizacji na dziś, 1 grudnia 2026" actions={<ReportActions />} />
        <RiskPanel risk={RISK} />

        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Ukończenie obowiązkowych" value="78" unit="%" progress={{ value: 78, tone: 'accent' }} hint="+9 pp od września" hintTone="ok" />
          <KpiCard label="Aktywni użytkownicy" value="41" unit="/ 48" hint="7 zaproszonych" />
          <KpiCard label="Zaległe szkolenia" value="5" valueTone="warn" hint="najstarsze 12 dni" hintTone="warn" href="#status" />
          <KpiCard label="Zgłaszalność phishingowa" value="Za mało danych" placeholder placeholderPill={null} />
        </div>

        <div className="mb-6">
          <CompletionTrendChart points={TRENDS} />
        </div>

        <div className="mb-6">
          <DepartmentsTable
            rows={[
              { departmentId: 'f', departmentName: 'Finanse', completionRate: 72, mandatoryTotal: 18, mandatoryCompleted: 13 },
              { departmentId: 'i', departmentName: 'IT', completionRate: 100, mandatoryTotal: 16, mandatoryCompleted: 16 },
              { departmentId: 's', departmentName: 'Sprzedaż', completionRate: 41, mandatoryTotal: 24, mandatoryCompleted: 10 },
            ]}
          />
        </div>

        <Card className="mb-6 p-5">
          <h2 className="mb-3 text-lg font-bold">Formularze, przyciski i stany</h2>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <SearchInput placeholder="Szukaj osoby" aria-label="Szukaj osoby" />
            <SelectField aria-label="Dział" defaultValue="all">
              <option value="all">Wszystkie działy</option>
              <option value="f">Finanse</option>
            </SelectField>
            <input type="date" aria-label="Termin" className="h-10 rounded-btn border border-border bg-surface px-3 text-ink" defaultValue="2026-12-15" />
          </div>
          <div className="mb-4 flex flex-wrap gap-2">
            <Button>Przypisz kurs</Button>
            <Button variant="secondary">Anuluj</Button>
            <Button variant="ghost">Szczegóły</Button>
            <Button variant="danger">Anuluj kampanię</Button>
            <Button disabled>Wyłączony</Button>
          </div>
          <div className="mb-4 flex flex-wrap gap-2">
            <Pill tone="ok" dot>
              Ukończony
            </Pill>
            <Pill tone="warn" dot>
              Po terminie
            </Pill>
            <Pill tone="danger">Nieudane</Pill>
            <Pill tone="acc">W toku</Pill>
            <Pill tone="off">Wyłączone</Pill>
          </div>
          <div className="mb-4 max-w-sm space-y-2">
            <ProgressBar value={92} tone="success" label="Ukończenie IT" />
            <ProgressBar value={64} tone="accent" label="Ukończenie Sprzedaż" />
            <ProgressBar value={31} tone="warning" label="Ukończenie Finanse" />
          </div>
          <p role="status" className="mb-2 rounded-btn bg-success-soft px-3 py-2 text-sm text-success-ink">
            Zapisano ustawienia.
          </p>
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger-ink">
            Nie udało się zapisać - spróbuj ponownie.
          </p>
        </Card>

        <Card id="status" className="mb-6">
          <Table>
            <thead>
              <tr>
                <Th>Osoba</Th>
                <Th>Dział</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Anna Nowak', 'Finanse', <Pill key="a" tone="ok">Ukończone</Pill>],
                ['Jan Kowalski', 'Sprzedaż', <Pill key="b" tone="warn">Po terminie</Pill>],
                ['Ewa Wiśniewska', 'IT', <Pill key="c" tone="acc">W toku</Pill>],
              ].map(([name, department, status]) => (
                <Tr key={String(name)}>
                  <Td className="font-semibold">{name}</Td>
                  <Td className="text-muted">{department}</Td>
                  <Td>{status}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>

        <Card className="mb-6">
          <EmptyState icon={Inbox} title="Brak zgłoszeń w tym okresie" description="Gdy pracownicy zgłoszą podejrzaną wiadomość, zobaczysz ją tutaj." />
        </Card>
      </PageContainer>
      {searchParams.modal === '1' && <HarnessModal />}
    </div>
  );
}
