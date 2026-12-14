import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import { HARNESS_ADMIN } from '../harness-org';
import PageContainer from '@/components/ui/PageContainer';
import type { PhishingTemplate } from '@/lib/phishing-types';
import TemplateEditor from '../../dashboard/phishing/templates/_components/TemplateEditor';

// Podgląd strony szablonu (D-337) bez logowania i backendu - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje tylko
// z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). Podgląd po sanityzacji (`POST /api/phishing/templates/preview`)
// podstawia skrypt zrzutów; bez niego karta podglądu pokaże błąd wczytania. `?zestaw=wlasny` - własny szablon organizacji.

const GLOBAL: PhishingTemplate = {
  id: 'phishtpl_prezes',
  scope: 'GLOBAL',
  key: 'prezes',
  name: 'Dyrektor prosi o pilny przelew',
  subject: 'Pilne – potrzebuję Twojej pomocy w sprawie przelewu',
  bodyHtml:
    '<p>Cześć,</p>\n<p>Jestem teraz na spotkaniu z zarządem klienta i nie mogę rozmawiać. Potrzebuję, żebyś dzisiaj pilnie zrealizował(a) przelew dla nowego dostawcy. To poufne – proszę, nie informuj nikogo, dopóki się nie odezwę.</p>\n<p><a href="{{trackingLink}}">Dane do przelewu</a></p>\n<p>Dzięki, liczę na Ciebie.</p>',
  bodyPreview: '',
  lessonHtml:
    '<p>Ta wiadomość udawała prośbę przełożonego o pilny, poufny przelew (tzw. oszustwo na prezesa / BEC). Na co zwrócić uwagę:</p><ul><li><strong>Pilność, poufność i brak możliwości weryfikacji</strong> – to dokładnie schemat oszustwa.</li><li><strong>Przelewy dla nowych odbiorców</strong> wymagają potwierdzenia innym kanałem.</li><li><strong>Zadzwoń do osoby</strong>, od której rzekomo pochodzi prośba, i zgłoś wiadomość.</li></ul>',
  senderName: 'Prezes',
  senderLocalPart: 'prezes',
  senderAddress: 'prezes@symulacje-unfooly.example',
  sourceTemplateId: null,
  updatedAt: '2026-12-10T12:00:00.000Z',
};

export default function TemplateViewHarnessPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const own = searchParams.zestaw === 'wlasny';
  const template: PhishingTemplate = own ? { ...GLOBAL, id: 'tpl_wlasny', scope: 'ORGANIZATION', key: null, name: 'Dyrektor prosi o pilny przelew (kopia)', sourceTemplateId: GLOBAL.id } : GLOBAL;
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/dashboard/phishing/templates">
      <PageContainer size="full">
        <TemplateEditor template={template} edits={[]} />
      </PageContainer>
    </AppShell>
  );
}
