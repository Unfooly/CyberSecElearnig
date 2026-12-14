import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { HARNESS_ADMIN } from '../harness-org';
import ReportDetail from '../../reports/_components/ReportDetail';

// Podgląd szczegółów zgłoszenia ORG_ADMIN (D-314) bez logowania - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje tylko
// z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). Szczegóły pobierają /api/threat-reports/inbox/harness - bez backendu
// odpowiedź podstawia skrypt zrzutów (Playwright page.route); bez podstawienia widać stan błędu.
export default function ReportDetailHarnessPage() {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/reports">
      <PageContainer size="full">
        <ReportDetail id="harness" />
      </PageContainer>
    </AppShell>
  );
}
