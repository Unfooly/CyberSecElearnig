import type { ReactNode } from 'react';
import { formatYear } from '@/lib/datetime';
import { ArrowRight, Check, GraduationCap, Mail, ShieldCheck } from '@/components/icons';
import IconCredit from '@/components/IconCredit';
import Logo from '@/components/Logo';
import { ButtonLink } from '@/components/ui/Button';
import ComplianceExplorer from './ComplianceExplorer';
import DashboardPreview from './DashboardPreview';
import DemoForm from './DemoForm';
import { BTN_LG, BTN_ON_DARK, DARK, WRAP } from './layout-constants';

export { LandingNav } from './LandingNav';

// Strona główna w palecie „fiolet” (makieta 00, D-257): plakietka, dwuwierszowy nagłówek z liliową drugą linią, podgląd dashboardu z
// prawdziwych komponentów, „Trzy rzeczy, jedno miejsce”, „Start w jedno popołudnie”, pas zaproszenia na demo. Film, zgodność i cennik z
// formularzem demo zostają (D-226). Poświata: jedna plama u góry strony (nagłówek) + przyciski główne + karta wyróżniona.
const H2 = 'text-[30px] font-extrabold leading-[1.12] tracking-[-0.03em] text-ink [text-wrap:balance] sm:text-[38px] lg:text-[44px]';
const LEAD = `text-lg ${DARK.muted}`;
const CARD = `rounded-card border ${DARK.border} ${DARK.surface}`;

function Accent({ children }: { children: ReactNode }) {
  return <span className="text-lilac">{children}</span>;
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className={`text-xs font-bold uppercase tracking-[0.14em] ${DARK.accentText}`}>{children}</p>;
}

function SectionHeader({ title, lead }: { title: ReactNode; lead?: string }) {
  return (
    <div className="mx-auto mb-10 flex max-w-[760px] flex-col items-center gap-3 text-center lg:mb-12">
      <h2 className={H2}>{title}</h2>
      {lead && <p className={LEAD}>{lead}</p>}
    </div>
  );
}

function Checks({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-[15px] text-ink">
          <Check size={18} strokeWidth={2.6} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  );
}

/* ---------- Nagłówek + podgląd dashboardu ---------- */

export function Hero() {
  return (
    // Jedyna plama poświaty strony (zasada D-257) - za nagłówkiem, u góry.
    <section className="relative bg-[radial-gradient(900px_520px_at_50%_-6%,var(--glow-top),transparent_68%)] bg-no-repeat">
      <div className={`${WRAP} relative flex flex-col items-center gap-6 pb-14 pt-14 text-center lg:pb-16 lg:pt-20`}>
        <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/60 px-3.5 py-1.5 text-sm text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-accent-ink" aria-hidden="true" />
          Szkolenia i symulacje phishingu dla firm
        </p>
        <h1 className="max-w-[900px] text-[44px] font-extrabold leading-[1.02] tracking-[-0.04em] text-ink sm:text-[60px] lg:text-[76px]">
          Zespół, którego
          <br />
          <Accent>nikt nie nabierze</Accent>
        </h1>
        <p className={`max-w-[680px] text-lg sm:text-xl ${DARK.muted}`}>
          Krótkie kursy w formie śledztwa, symulacje phishingu i raport, który pokazujesz zarządowi albo audytorowi. Bez straszenia i bez
          nudnych slajdów.
        </p>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <ButtonLink href="#demo" className={BTN_LG}>
            Umów demo
          </ButtonLink>
          <ButtonLink href="#film" variant="secondary" className={`${BTN_LG} ${BTN_ON_DARK}`}>
            Zobacz film
          </ButtonLink>
        </div>
        <ul className={`flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-semibold ${DARK.muted}`}>
          {['Start w 1 dzień', 'Import zespołu z CSV', 'Dane w UE, zgodność z RODO'].map((fact) => (
            <li key={fact} className="inline-flex items-center gap-2">
              <Check size={16} strokeWidth={2.8} className="text-success" aria-hidden="true" />
              {fact}
            </li>
          ))}
        </ul>
      </div>
      <div className={`${WRAP} pb-16 lg:pb-24`}>
        <DashboardPreview />
      </div>
    </section>
  );
}

/* ---------- Trzy rzeczy, jedno miejsce ---------- */

// Tekst kart z makiety 00; listy pod nim to punkty z dawnych sekcji „Grywalizacja”, „Raporty” i „Automatyzacja” (D-226) - makieta ich nie ma,
// ale treść strony zostaje (zasada przebudowy: z makiety tylko wygląd).
const THREE = [
  {
    icon: GraduationCap,
    title: 'Kursy jak śledztwo',
    text: 'Każdy moduł to sprawa do rozwiązania w 5-12 minut. Pracownik sam znajduje, gdzie oszust się zdradził.',
    points: ['Także na telefonie', 'Poziomy, odznaki i ranking w firmie', 'Ścieżki szkoleń z certyfikatem, który każdy sprawdzi po kodzie'],
  },
  {
    icon: Mail,
    title: 'Symulacje phishingu',
    text: 'Bezpieczne, udawane ataki na skrzynki zespołu. Widzisz, kto kliknął, a kto zgłosił, i kto potrzebuje pomocy.',
    points: [
      'Kampanie w zaplanowanym oknie, dla działów albo osób',
      'Formularz zgłoszenia dla pracownika, skrzynka zgłoszeń dla IT',
      'Reakcje automatyczne: kurs po kliknięciu w symulację, ścieżka dla nowych osób',
    ],
    highlight: true,
  },
  {
    icon: ShieldCheck,
    title: 'Raport dla zarządu i audytora',
    text: 'Ukończenia z datami, wyniki symulacji i trend ryzyka. Gotowy dowód szkoleń pod NIS2 i ISO 27001.',
    points: [
      'Kto ukończył, kto ma zaległości - według działów',
      'Wskaźnik ryzyka organizacji z trendem i grupy ryzyka',
      'Eksport raportu dla zarządu, audytora i ubezpieczyciela',
    ],
  },
];

export function ThreeThingsSection() {
  return (
    <section id="produkt" className="scroll-mt-20 py-16 lg:py-24">
      <div className={WRAP}>
        <SectionHeader
          title={
            <>
              Trzy rzeczy, <Accent>jedno miejsce</Accent>
            </>
          }
          lead="Uczysz ludzi, sprawdzasz ich w praktyce i masz na to dowód."
        />
        <div className="grid gap-4 md:grid-cols-3 lg:gap-5">
          {THREE.map(({ icon: Icon, title, text, points, highlight }) => (
            <article
              key={title}
              className={`card-surface flex flex-col gap-4 rounded-card border p-6 lg:p-7 ${
                highlight ? 'border-lilac/35 shadow-glow-card' : 'border-border'
              }`}
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/20 text-lilac" aria-hidden="true">
                <Icon size={20} strokeWidth={2} />
              </span>
              <h3 className="text-xl font-bold text-ink">{title}</h3>
              <p className={`text-[15px] leading-relaxed ${DARK.muted}`}>{text}</p>
              <ul className="mt-auto flex flex-col gap-2 border-t border-border pt-4">
                {points.map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-sm text-ink">
                    <Check size={16} strokeWidth={2.6} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- Start w jedno popołudnie ---------- */

const STEPS = [
  { title: 'Zaproś zespół', text: 'Wgraj plik CSV albo zaproś ludzi e-mailem i podziel ich na działy.' },
  {
    title: 'Przypisz ścieżkę',
    text: 'Wybierz kursy obowiązkowe i termin. Przypomnienia wychodzą same: e-mailem przed terminem i po nim.',
  },
  { title: 'Mierz i raportuj', text: 'Dashboard pokazuje postęp na bieżąco, a raport pobierasz jednym kliknięciem.' },
];

export function StartSection() {
  return (
    <section id="jak" className="scroll-mt-20 py-16 lg:py-24">
      <div className={WRAP}>
        <SectionHeader
          title={
            <>
              Start w <Accent>jedno popołudnie</Accent>
            </>
          }
        />
        <ol className="grid gap-4 md:grid-cols-3 lg:gap-5">
          {STEPS.map((step, index) => (
            <li key={step.title} className={`${CARD} flex flex-col gap-4 p-6 lg:p-7`}>
              <span
                className="flex h-10 w-10 items-center justify-center rounded-full border border-border-strong text-base font-bold text-ink"
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <h3 className="text-xl font-bold text-ink">
                <span className="sr-only">Krok {index + 1}: </span>
                {step.title}
              </h3>
              <p className={`text-[15px] leading-relaxed ${DARK.muted}`}>{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------- Zgodność ---------- */

export function ComplianceSection() {
  return (
    <section id="zgodnosc" className="scroll-mt-20 py-16 lg:py-24">
      <div className={WRAP}>
        <div className="mx-auto mb-12 flex max-w-[760px] flex-col items-center gap-4 text-center">
          <Eyebrow>Zgodność</Eyebrow>
          <h2 className={H2}>
            Szkolenia, które <Accent>przejdą audyt</Accent>
          </h2>
          <p className={LEAD}>Wybierz przepis albo normę i zobacz, czego wymaga i czym Unfooly to dokumentuje.</p>
        </div>
        <ComplianceExplorer />
      </div>
    </section>
  );
}

/* ---------- Cennik ---------- */

const PRICE_FEATURES = [
  'Wszystkie kursy i ścieżki z certyfikatami',
  'Symulacje phishingu i skrzynka zgłoszeń',
  'Nielimitowani administratorzy',
  'Raporty i eksport',
  'Import CSV i zaproszenia',
  'Grywalizacja: poziomy, odznaki, ranking',
  'Wsparcie e-mail w dni robocze',
];

// Cennik bez kwot (decyzja właściciela 2026-11-29): wycena indywidualna, podawana na demo.
export function PricingSection() {
  return (
    <section id="cennik" className="scroll-mt-20 py-16 lg:py-24">
      <div className={`${WRAP}`}>
        <div className={`${CARD} grid gap-10 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-14`}>
          <div className="flex flex-col gap-6">
            <Eyebrow>Cennik</Eyebrow>
            <h2 className={H2}>Jedna cena za pracownika, wszystkie moduły w planie</h2>
            <div>
              <p className="text-[26px] font-extrabold tracking-[-0.02em] text-lilac">Wycena indywidualna</p>
              <p className={`mt-2 text-base ${DARK.muted}`}>Cena zależy od liczby pracowników, rozliczenie roczne. Podamy ją na demo albo mailowo w 1 dzień roboczy.</p>
            </div>
            <Checks items={PRICE_FEATURES} />
          </div>
          <DemoForm />
        </div>
      </div>
    </section>
  );
}

/* ---------- Pas zaproszenia na demo i stopka ---------- */

export function DemoBand() {
  return (
    <section className="py-16 lg:py-24">
      <div className={WRAP}>
        <div className="flex flex-col items-center gap-5 rounded-[28px] border border-lilac/20 bg-accent/10 px-6 py-14 text-center sm:px-10 lg:py-20">
          <h2 className={H2}>
            Sprawdź, czy Twój zespół <Accent>da się nabrać</Accent>
          </h2>
          <p className={LEAD}>Pokażemy platformę na żywo i ustawimy pierwszą symulację.</p>
          <div className="flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
            <ButtonLink href="#demo" className={BTN_LG}>
              Umów demo <ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
            </ButtonLink>
            <ButtonLink href="/register" variant="secondary" className={`${BTN_LG} ${BTN_ON_DARK}`}>
              Załóż konto firmy
            </ButtonLink>
          </div>
        </div>
      </div>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className={`py-10 text-sm ${DARK.muted}`}>
      <div className={`${WRAP} flex flex-col gap-6 md:flex-row md:items-center md:justify-between`}>
        <div className="flex flex-col items-start gap-1.5">
          <Logo variant="white" height={24} />
          <span>
            <span translate="no">Unfooly</span> (an-FU-li): nie do nabrania. © {formatYear()} Unfooly
          </span>
          <IconCredit className="text-xs" />
        </div>
        <nav aria-label="Stopka" className="flex flex-wrap gap-x-6 gap-y-2">
          {[
            ['#produkt', 'Produkt'],
            ['#cennik', 'Cennik'],
            ['#demo', 'Kontakt'],
            ['/regulamin', 'Regulamin'],
            ['/polityka-prywatnosci', 'Polityka prywatności'],
            ['/bezpieczenstwo', 'Bezpieczeństwo'],
          ].map(([href, label]) => (
            <a key={href} href={href} className="text-muted hover:text-ink hover:underline">
              {label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
