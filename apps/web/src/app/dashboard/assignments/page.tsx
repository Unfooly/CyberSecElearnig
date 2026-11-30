import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';
import Topbar from '@/components/Topbar';
import PageContainer from '@/components/ui/PageContainer';
import AssignmentsPageClient from './_components/AssignmentsPageClient';

// Przypisania kursów (D-232). Dostęp (ORG_ADMIN) egzekwują middleware.ts i apps/api - to tylko zabezpieczenie na wypadek braku cookie.
export default function AssignmentsPage() {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;

  return (
    <div className="min-h-dvh bg-paper">
      <Topbar userEmail={userEmail} />
      <PageContainer size={1280}>
        <AssignmentsPageClient />
      </PageContainer>
    </div>
  );
}
