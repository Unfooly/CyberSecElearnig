import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { Role } from '@cyberszkolo/shared';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';
import { isSafeId } from '@/lib/safe-id';
import ReportDetail from '../_components/ReportDetail';

export const metadata = { title: 'Zgłoszenie' };

// Szczegóły zgłoszenia: wyłącznie ORG_ADMIN (kierownik działu nie widzi treści, zgłaszającego ani notatek).
export default function ReportDetailPage({ params }: { params: { id: string } }) {
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const payload = decodeJwtPayload(accessToken);
  if (payload?.role !== Role.ORG_ADMIN) {
    redirect('/reports');
  }
  if (!isSafeId(params.id)) {
    notFound();
  }

  return (
    <AppShell userEmail={payload.email ?? null} role={payload.role}>
      {/* Dwie kolumny od lg (D-314) - szerzej niż dawna jedna kolumna (900). */}
      <PageContainer size={1280}>
        <ReportDetail id={params.id} />
      </PageContainer>
    </AppShell>
  );
}
