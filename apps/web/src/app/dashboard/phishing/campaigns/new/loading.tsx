import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';
import { NEW_CAMPAIGN_BREADCRUMBS, NEW_CAMPAIGN_FIRST_STEP } from '../_components/campaigns-url';

// Szkielet kreatora kampanii na czas pobierania szablonów, działów i konfiguracji (D-296, układ D-336): nagłówek, kroki w karcie,
// formularz (7/12) i podgląd (5/12) w tym samym układzie co kreator. Bez animacji przy prefers-reduced-motion.
export default function NewCampaignLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        {/* Komunikat poza poddrzewem aria-busy - czytniki wstrzymują ogłoszenia z „zajętego” fragmentu. */}
        <p role="status" className="sr-only">
          Wczytywanie kreatora kampanii…
        </p>
        <div aria-busy="true">
          <PageHeader title="Nowa kampania" breadcrumbs={NEW_CAMPAIGN_BREADCRUMBS} subtitle={NEW_CAMPAIGN_FIRST_STEP} />
          <div aria-hidden="true" className="space-y-5">
            <div className="hidden h-16 rounded-card border border-border bg-surface motion-safe:animate-pulse lg:block" />
            <div className="grid gap-6 xl:grid-cols-12">
              <div className="h-[32rem] rounded-card border border-border bg-surface motion-safe:animate-pulse xl:col-span-7" />
              <div className="hidden h-[32rem] rounded-card border border-border bg-surface motion-safe:animate-pulse xl:col-span-5 xl:block" />
            </div>
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
