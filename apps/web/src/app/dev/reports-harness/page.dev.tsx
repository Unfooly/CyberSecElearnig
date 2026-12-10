import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import { HARNESS_ADMIN } from '../harness-org';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import AdminInbox from '../../reports/_components/AdminInbox';

// Podgląd listy zgłoszeń ORG_ADMIN v2 (D-292) bez logowania - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje tylko
// z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). Lista pobiera /api/threat-reports/inbox - bez backendu odpowiedź podstawia
// skrypt zrzutów (Playwright page.route); bez podstawienia widać stan błędu. Parametry adresu jak na /reports (?status=&q=&zrodlo=...).
export default function ReportsHarnessPage() {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/reports">
      <PageContainer size={1280}>
        <PageHeader title="Zgłoszenia podejrzanych wiadomości" info="Zgłoszenia pracowników do analizy. Zgłoszenia ćwiczebnych symulacji nie trafiają do tej listy." />
        <AdminInbox timezone="Europe/Warsaw" />
      </PageContainer>
    </AppShell>
  );
}
