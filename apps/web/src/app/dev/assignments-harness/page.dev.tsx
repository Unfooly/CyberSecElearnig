import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import { HARNESS_ADMIN } from '../harness-org';
import PageContainer from '@/components/ui/PageContainer';
import AssignmentsPageClient from '../../dashboard/assignments/_components/AssignmentsPageClient';

// Podgląd Szkoleń (D-303, D-332) bez logowania - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje tylko z
// NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). Strona pobiera /api/course-assignments/courses, /api/learning-paths
// i /api/users/departments - bez backendu odpowiedzi podstawia skrypt zrzutów (Playwright page.route); bez podstawienia widać stan błędu.
export default function AssignmentsHarnessPage() {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/dashboard/assignments">
      <PageContainer size="full">
        <AssignmentsPageClient />
      </PageContainer>
    </AppShell>
  );
}
