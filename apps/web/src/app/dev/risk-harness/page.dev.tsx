import { notFound } from 'next/navigation';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import type { RiskOverview } from '@/lib/dashboard-types';
import RiskPanel from '../../dashboard/_components/RiskPanel';

// Podgląd panelu ryzyka (D-228) bez backendu i logowania - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje tylko
// z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). `?state=empty` - organizacja bez danych.
const SAMPLE: RiskOverview = {
  organization: { people: 64, score: 52, level: 'MEDIUM', trainingScore: 38, phishingScore: 61, drivers: [{ code: 'CLICKS', value: 24.5 }] },
  departments: [
    { kind: 'DEPARTMENT', departmentId: 's', name: 'Sprzedaż', people: 18, score: 78, level: 'HIGH', trainingScore: 55, phishingScore: 93, drivers: [{ code: 'SUBMITS', value: 16.7 }] },
    { kind: 'DEPARTMENT', departmentId: 'k', name: 'Księgowość', people: 9, score: 49, level: 'MEDIUM', trainingScore: 80, phishingScore: 28, drivers: [{ code: 'OVERDUE', value: 4 }] },
    { kind: 'DEPARTMENT', departmentId: 'm', name: 'Marketing i komunikacja zewnętrzna', people: 11, score: 36, level: 'MEDIUM', trainingScore: 20, phishingScore: 47, drivers: [{ code: 'LOW_REPORTING', value: 9.1 }] },
    { kind: 'DEPARTMENT', departmentId: 'i', name: 'IT', people: 14, score: 9, level: 'LOW', trainingScore: 7, phishingScore: 10, drivers: [] },
    { kind: 'OTHER', departmentId: null, name: 'Pozostałe działy (za mało osób w pojedynczych działach)', people: 12, score: 30, level: 'LOW', trainingScore: 30, phishingScore: null, drivers: [{ code: 'INCOMPLETE', value: 30 }] },
  ],
  recommendations: [
    { departmentName: 'Sprzedaż', driver: { code: 'SUBMITS', value: 16.7 } },
    { departmentName: 'Księgowość', driver: { code: 'OVERDUE', value: 4 } },
    { departmentName: 'Marketing i komunikacja zewnętrzna', driver: { code: 'LOW_REPORTING', value: 9.1 } },
  ],
  // 30 dni malejącego ryzyka (z dniami bez danych na początku).
  history: Array.from({ length: 30 }, (_, index) => {
    const score = index < 3 ? null : Math.round(66 - index * 0.5 + (index % 4) * 1.5);
    return { day: `2026-11-${String(index + 1).padStart(2, '0')}`, score, trainingScore: score, phishingScore: null };
  }),
  minDepartmentSize: 5,
  phishingWindowDays: 90,
};

export default function RiskHarnessPage({ searchParams = {} }: { searchParams?: { state?: string } }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const risk: RiskOverview =
    searchParams.state === 'empty'
      ? { ...SAMPLE, organization: { people: 3, score: null, level: null, trainingScore: null, phishingScore: null, drivers: [] }, departments: [], recommendations: [] }
      : SAMPLE;
  return (
    <div className="min-h-dvh bg-paper">
      <PageContainer size={1280}>
        <PageHeader title="Dashboard" subtitle="Podgląd panelu ryzyka" />
        <RiskPanel risk={risk} />
      </PageContainer>
    </div>
  );
}
