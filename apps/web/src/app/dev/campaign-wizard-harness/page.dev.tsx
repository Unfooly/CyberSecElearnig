import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import { HARNESS_ADMIN } from '../harness-org';
import { ButtonLink } from '@/components/ui/Button';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import type { PhishingConfig, PhishingTemplate } from '@/lib/phishing-types';
import CampaignWizard from '../../dashboard/phishing/campaigns/_components/CampaignWizard';

// Podgląd kreatora kampanii (D-296) bez logowania i backendu - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje tylko
// z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). Liczbę odbiorców (`POST /api/phishing/campaigns/audience`) podstawia
// skrypt zrzutów; bez niego krok „Odbiorcy” pokaże błąd połączenia. `?zestaw=pusty` - organizacja bez szablonów; `?szablon=<id>` jak z galerii.

const LESSON = '<p><strong>Po czym poznać:</strong> presja czasu, groźba utraty dostępu, link do logowania w wiadomości.</p>';
let next = 0;
function template(scope: PhishingTemplate['scope'], name: string, senderName: string, local: string, subject: string, body: string): PhishingTemplate {
  next += 1;
  return {
    id: `wz-${next}`,
    scope,
    key: scope === 'GLOBAL' ? `k${next}` : null,
    name,
    subject,
    bodyHtml: body,
    bodyPreview: '',
    lessonHtml: LESSON,
    senderName,
    senderLocalPart: local,
    senderAddress: `${local}@symulacje-unfooly.example`,
    sourceTemplateId: null,
    updatedAt: '2026-12-10T12:00:00.000Z',
  };
}
const link = (text: string) =>
  `<p><a href="{{trackingLink}}" style="display:inline-block;background:#1f5fbf;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:bold">${text}</a></p>`;

const TEMPLATES: PhishingTemplate[] = [
  template('GLOBAL', 'Dyrektor prosi o pilny przelew', 'Prezes', 'prezes', 'Pilne – potrzebuję Twojej pomocy w sprawie przelewu', `<p>Jestem na spotkaniu i nie mogę rozmawiać. Zleć dziś przelew do nowego kontrahenta.</p>${link('Szczegóły przelewu')}`),
  template('GLOBAL', 'Faktura do zapłaty – przeterminowana', 'Dział Rozliczeń', 'rozliczenia', 'Przeterminowana faktura FV/2027/0412 – prosimy o pilną płatność', `<p>Termin płatności minął 7 dni temu.</p>${link('Pobierz fakturę')}`),
  template('GLOBAL', 'HR – zmiany w planie urlopów', 'Dział HR', 'hr', 'Aktualizacja planu urlopów – wymagane potwierdzenie', `<p>Prosimy o potwierdzenie planu urlopów do końca tygodnia.</p>${link('Potwierdź plan')}`),
  template('GLOBAL', 'IT – pilna aktualizacja zabezpieczeń', 'Dział IT', 'it-support', 'Pilna aktualizacja zabezpieczeń Twojego komputera', `<p>Na Twoim komputerze brakuje krytycznej aktualizacji.</p>${link('Zainstaluj')}`),
  template('GLOBAL', 'Przesyłka kurierska – niedoręczona paczka', 'Szybka Paczka', 'powiadomienia', 'Nie udało się doręczyć Twojej przesyłki – potwierdź adres', `<p>Kurier nie zastał nikogo pod wskazanym adresem.</p>${link('Potwierdź adres')}`),
  template('GLOBAL', 'Reset hasła do poczty firmowej', 'Poczta firmowa', 'centrum-konta', 'Twoje hasło do poczty wygasa dzisiaj – zaloguj się, aby je zachować', `<p>Twoje hasło wygaśnie za 4 godziny. Zaloguj się, aby zachować obecne hasło i dostęp do skrzynki.</p>${link('Zachowaj hasło')}<p>Jeśli nie zalogujesz się w ciągu 4 godzin, dostęp do skrzynki zostanie zablokowany.</p><p>Centrum konta</p>`),
  template('ORGANIZATION', 'Sklep – Flash Sale przed Świętami', 'TechSklep Promocje', 'promocje', 'Flash Sale: do 15% zniżki – zostały ostatnie godziny!', `<p>Tylko dziś dodatkowy rabat na elektronikę.</p>${link('Do sklepu')}`),
  template(
    'ORGANIZATION',
    'Bardzo długa nazwa szablonu przygotowanego przez administratora dla działu sprzedaży regionu północnego i oddziałów zagranicznych',
    'Centrum Obsługi Klientów Korporacyjnych i Partnerów Handlowych',
    'obsluga-klientow-korporacyjnych-i-partnerow',
    'Bezzwłocznie_potwierdź_dane_konta_klienta_korporacyjnego_bez_spacji_w_temacie_żeby_sprawdzić_łamanie',
    `<p>W związku z migracją systemu rozliczeń prosimy o potwierdzenie danych konta firmowego.</p>${link('Potwierdź dane')}`,
  ),
];

const DEPARTMENTS = [
  { id: 'd1', name: 'Sprzedaż', simulationDifficulty: 'MEDIUM' as const },
  { id: 'd2', name: 'Finanse', simulationDifficulty: 'HARD' as const },
  { id: 'd3', name: 'IT', simulationDifficulty: 'HARD' as const },
  { id: 'd4', name: 'Obsługa klienta i partnerów handlowych regionu północnego', simulationDifficulty: 'EASY' as const },
];
const CONFIG: PhishingConfig = { transport: 'mailersend', configured: true, reason: null, senderDomain: 'symulacje-unfooly.example', landingHost: 'konto-pomoc.example', sendsRealMail: true };

export default function CampaignWizardHarnessPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const templates = searchParams.zestaw === 'pusty' ? [] : TEMPLATES;
  const requested = typeof searchParams.szablon === 'string' ? searchParams.szablon : null;
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={HARNESS_ADMIN.nav} currentPath="/dashboard/phishing/campaigns/new">
      <PageContainer size={1280}>
        <PageHeader
          title="Nowa kampania"
          actions={
            <ButtonLink href="/dashboard/phishing/campaigns" variant="secondary">
              Wszystkie kampanie
            </ButtonLink>
          }
        />
        <CampaignWizard
          templates={templates}
          departments={DEPARTMENTS}
          config={CONFIG}
          initialTemplateId={requested && templates.some((item) => item.id === requested) ? requested : null}
        />
      </PageContainer>
    </AppShell>
  );
}
