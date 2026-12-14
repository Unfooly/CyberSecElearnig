import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';
import { GENERATOR_BREADCRUMBS, GENERATOR_SUBTITLE } from '../_components/templates-url';

// Szkielet strony „Szablon ze zrzutu maila” na czas sprawdzania dostępności i limitu generatora (D-297, układ D-335): nagłówek, kroki,
// karta wgrania (8/12) i „Co powstanie” (4/12) w tym samym układzie. Bez animacji przy prefers-reduced-motion.
export default function GenerateTemplateLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        {/* Komunikat poza poddrzewem aria-busy - czytniki wstrzymują ogłoszenia z „zajętego” fragmentu. */}
        <p role="status" className="sr-only">
          Wczytywanie generatora szablonów…
        </p>
        <div aria-busy="true">
          <PageHeader title="Szablon ze zrzutu maila" breadcrumbs={GENERATOR_BREADCRUMBS} subtitle={GENERATOR_SUBTITLE} />
          <div aria-hidden="true" className="space-y-5">
            <div className="h-14 rounded-card border border-border bg-surface motion-safe:animate-pulse" />
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="h-[30rem] rounded-card border border-border bg-surface motion-safe:animate-pulse lg:col-span-8" />
              <div className="hidden h-80 rounded-card border border-border bg-surface motion-safe:animate-pulse lg:col-span-4 lg:block" />
            </div>
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
