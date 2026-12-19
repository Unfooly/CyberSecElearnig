import { notFound } from 'next/navigation';
import AppShell from '@/components/shell/AppShell';
import { HARNESS_ADMIN } from '../harness-org';
import PageContainer from '@/components/ui/PageContainer';
import type { PhishingTemplate, TemplateGeneratorStatus } from '@/lib/phishing-types';
import TemplatesGallery from '../../dashboard/phishing/templates/_components/TemplatesGallery';

// Podgląd galerii szablonów (D-295) bez logowania i backendu - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx` istnieje tylko
// z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). `?zestaw=limit` - wyczerpany limit generatora, `?zestaw=bez-generatora`,
// `?zestaw=pusty` - same filtry bez szablonów, `?zestaw=blad` - lista nie przyszła z API. Parametry galerii jak na /dashboard/phishing/templates (?typ=&q=).

let next = 0;
function template(scope: PhishingTemplate['scope'], name: string, senderName: string, local: string, subject: string, bodyPreview: string): PhishingTemplate {
  next += 1;
  return {
    id: `harness-${next}`,
    scope,
    key: scope === 'GLOBAL' ? `k${next}` : null,
    name,
    subject,
    bodyHtml: '',
    bodyPreview,
    lessonHtml: '',
    senderName,
    senderLocalPart: local,
    senderAddress: `${local}@symulacje-unfooly.example`,
    sourceTemplateId: null,
    updatedAt: '2026-12-10T12:00:00.000Z',
  };
}

const TEMPLATES: PhishingTemplate[] = [
  template('GLOBAL', 'Dyrektor prosi o pilny przelew', 'Prezes', 'prezes', 'Pilne – potrzebuję Twojej pomocy w sprawie przelewu', 'Jestem na spotkaniu i nie mogę rozmawiać. Potrzebuję, żebyś jeszcze dziś zlecił przelew do nowego kontrahenta. Szczegóły w załączonym linku.'),
  template('GLOBAL', 'Faktura do zapłaty – przeterminowana', 'Dział Rozliczeń', 'rozliczenia', 'Przeterminowana faktura FV/2027/0412 – prosimy o pilną płatność', 'Informujemy, że termin płatności faktury minął 7 dni temu. Aby uniknąć naliczenia odsetek, prosimy o opłacenie należności.'),
  template('GLOBAL', 'HR – zmiany w planie urlopów', 'Dział HR', 'hr', 'Aktualizacja planu urlopów – wymagane potwierdzenie', 'W związku ze zmianą regulaminu prosimy o potwierdzenie planu urlopów do końca tygodnia.'),
  template('GLOBAL', 'IT – pilna aktualizacja zabezpieczeń', 'Dział IT', 'it-support', 'Pilna aktualizacja zabezpieczeń Twojego komputera', 'Wykryliśmy, że na Twoim komputerze brakuje krytycznej aktualizacji. Zainstaluj ją przed końcem dnia.'),
  template('GLOBAL', 'Przesyłka kurierska – niedoręczona paczka', 'Szybka Paczka', 'powiadomienia', 'Nie udało się doręczyć Twojej przesyłki – potwierdź adres', 'Kurier nie zastał nikogo pod wskazanym adresem. Potwierdź dane, aby umówić ponowną dostawę.'),
  template('GLOBAL', 'Reset hasła do poczty firmowej', 'Poczta firmowa', 'centrum-konta', 'Twoje hasło do poczty wygasa dzisiaj – zaloguj się, aby je zachować', 'Twoje hasło wygaśnie za 4 godziny. Zaloguj się, aby zachować obecne hasło i dostęp do skrzynki.'),
  template('ORGANIZATION', 'Sklep – Flash Sale przed Świętami', 'TechSklep Promocje', 'promocje', 'Flash Sale: do 15% zniżki – zostały ostatnie godziny!', 'Tylko dziś dodatkowy rabat na elektronikę. Oferta wygasa o północy.'),
  template(
    'ORGANIZATION',
    'Bardzo długa nazwa szablonu przygotowanego przez administratora dla działu sprzedaży regionu północnego i oddziałów zagranicznych',
    'Centrum Obsługi Klientów Korporacyjnych i Partnerów Handlowych',
    'obsluga-klientow-korporacyjnych-i-partnerow',
    'Bezzwłocznie_potwierdź_dane_konta_klienta_korporacyjnego_bez_spacji_w_temacie_żeby_sprawdzić_łamanie',
    'Dzień dobry, w związku z migracją systemu rozliczeń prosimy o potwierdzenie danych konta firmowego. Brak potwierdzenia do piątku spowoduje zawieszenie dostępu do panelu klienta oraz wstrzymanie realizacji zamówień…',
  ),
];

// Opis i użycie jak z API listy (D-354), w kolejności TEMPLATES; ostatni (własny od zera) bez kategorii i trudności.
const LIST_FIELDS: Pick<PhishingTemplate, 'category' | 'difficulty' | 'usedCount' | 'clickRate'>[] = [
  { category: 'Prezes / Kadra zarządzająca', difficulty: 'HARD', usedCount: 3, clickRate: 32.6 },
  { category: 'Finanse / Rozliczenia', difficulty: 'MEDIUM', usedCount: 1, clickRate: 27.5 },
  { category: 'Kadry / HR', difficulty: 'EASY', usedCount: 1, clickRate: 12 },
  { category: 'Wsparcie IT', difficulty: 'MEDIUM', usedCount: 0, clickRate: null },
  { category: 'Logistyka / Kurier', difficulty: 'EASY', usedCount: 0, clickRate: null },
  { category: 'Bezpieczeństwo IT', difficulty: 'HARD', usedCount: 1, clickRate: 17.5 },
  { category: 'Logistyka / Kurier', difficulty: 'MEDIUM', usedCount: 1, clickRate: null },
  { category: null, difficulty: null, usedCount: 0, clickRate: null },
];
const LISTED: PhishingTemplate[] = TEMPLATES.map((item, index) => ({ ...item, ...LIST_FIELDS[index] }));

const GENERATOR: TemplateGeneratorStatus = { enabled: true, limit: 5, remaining: 3, resetsAt: null };

export default function TemplatesHarnessPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const set = searchParams.zestaw;
  const generator = set === 'bez-generatora' ? null : set === 'limit' ? { ...GENERATOR, remaining: 0 } : GENERATOR;
  return (
    <AppShell userEmail={HARNESS_ADMIN.email} navPreview={set === 'bez-danych-menu' ? undefined : HARNESS_ADMIN.nav} currentPath="/dashboard/phishing/templates">
      <PageContainer size="full">
        <TemplatesGallery templates={set === 'pusty' || set === 'blad' ? [] : LISTED} generator={generator} loadError={set === 'blad'} />
      </PageContainer>
    </AppShell>
  );
}
