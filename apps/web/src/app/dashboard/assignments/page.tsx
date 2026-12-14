import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import AssignmentsPageClient from './_components/AssignmentsPageClient';

// Szkolenia (dawniej Przypisania; D-232, układ D-332). Dostęp (ORG_ADMIN) egzekwują middleware.ts i apps/api - to tylko zabezpieczenie na wypadek braku cookie.
export default function AssignmentsPage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;

  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        <AssignmentsPageClient />
      </PageContainer>
    </AppShell>
  );
}
