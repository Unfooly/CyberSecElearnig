import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import { HARNESS_ADMIN } from '../harness-org';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import type { TemplateGeneratorStatus } from '@/lib/phishing-types';
import GenerateTemplateFlow from '../../dashboard/phishing/templates/_components/GenerateTemplateFlow';

// Podgląd strony „Szablon ze zrzutu maila” (D-297) bez logowania i backendu - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx`
// istnieje tylko z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). Odpowiedzi generatora i podglądu edytora podstawia skrypt
// zrzutów. `?zestaw=limit` - wyczerpany limit.

const STATUS: TemplateGeneratorStatus = { enabled: true, limit: 20, remaining: 7, resetsAt: null };

export default function TemplateGeneratorHarnessPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const status = searchParams.zestaw === 'limit' ? { ...STATUS, remaining: 0, resetsAt: '2026-12-11T09:30:00.000Z' } : STATUS;
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/dashboard/phishing/templates/generate">
      <PageContainer size={1280}>
        <PageHeader title="Szablon ze zrzutu maila" />
        <GenerateTemplateFlow status={status} senderDomain="symulacje-unfooly.example" />
      </PageContainer>
    </AppShell>
  );
}
