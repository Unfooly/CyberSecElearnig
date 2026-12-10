import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import UsersPageClient from '../../dashboard/users/_components/UsersPageClient';
import { HARNESS_ADMIN } from '../harness-org';

// Podgląd strony „Zespół” bez logowania - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje tylko z
// NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). Lista pobiera /api/users i /api/users/departments - bez backendu
// odpowiedzi podstawia skrypt zrzutów (Playwright page.route, fikcyjne osoby organizacji demo); bez podstawienia widać stan błędu.
export default function UsersHarnessPage() {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/dashboard/users">
      <PageContainer size={1280}>
        <UsersPageClient />
      </PageContainer>
    </AppShell>
  );
}
