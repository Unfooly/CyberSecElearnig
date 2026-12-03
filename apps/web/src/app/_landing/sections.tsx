import type { ReactNode } from 'react';
import { formatYear } from '@/lib/datetime';
import { ArrowRight, BarChart3, Check, Flag } from 'lucide-react';
import Logo from '@/components/Logo';
import { ButtonLink } from '@/components/ui/Button';
import ComplianceExplorer from './ComplianceExplorer';
import DemoForm from './DemoForm';
import { BTN_LG, BTN_ON_DARK, DARK, WRAP } from './layout-constants';

export { LandingNav } from './LandingNav';

// Strona główna w ciemnym stylu Unfooly (D-226): układ wskazany przez właściciela na nagraniu („tak chciałbym, żeby wyglądało, tylko w
// naszym stylu”) - wyśrodkowany nagłówek z kartami produktu, naprzemienne sekcje tekst + podgląd aplikacji, interaktywna zgodność,
// diagram automatyzacji, ciemne zakończenie. Kolory, teksty i podglądy są nasze (żadnych cudzych tekstów, liczb klientów ani grafik).
const H2 = 'text-[30px] font-extrabold leading-[1.12] tracking-[-0.02em] text-white [text-wrap:balance] sm:text-[38px] lg:text-[44px]';
const LEAD = `text-lg ${DARK.muted}`;
const CARD = `rounded-[20px] border ${DARK.border} ${DARK.surface}`;

function Accent({ children }: { children: ReactNode }) {
  return <span className="text-[#9D90FF]">{children}</span>;
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className={`text-xs font-bold uppercase tracking-[0.14em] ${DARK.accentText}`}>{children}</p>;
}

function Checks({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-[15px] text-white">
          <Check size={18} strokeWidth={2.6} className="mt-0.5 shrink-0 text-[#7FE0C3]" aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  );
}

/* ---------- Hero + karty produktu ---------- */

// Miniaturowe podglądy aplikacji na kartach (ozdoba - treść karty jest w tytule i opisie, więc aria-hidden).
function MiniCase() {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      <div className="flex items-center justify-between rounded-lg bg-[#23232A] px-3 py-2 text-xs font-bold text-white">
        <span>Moduł 3 z 5</span>
        <span className="rounded-full bg-accent px-2 py-0.5">+120 XP</span>
      </div>
      <div className="h-1.5 rounded-full bg-white/10">
        <div className="h-1.5 w-3/5 rounded-full bg-accent" />
      </div>
      <p className="text-[11px] font-semibold text-[#A8AFC2]">Poziom 3 · jeszcze 110 XP do poziomu 4</p>
    </div>
  );
}

function MiniCalendar() {
  const marked = [4, 9, 11, 16];
  return (
    <div className="grid grid-cols-7 gap-1" aria-hidden="true">
      {Array.from({ length: 21 }, (_, index) => (
        <span
          key={index}
          className={`flex h-6 items-center justify-center rounded text-[10px] font-semibold ${
            marked.includes(index) ? 'bg-accent text-white' : 'bg-white/5 text-[#A8AFC2]'
          }`}
        >
          {index + 1}
        </span>
      ))}
    </div>
  );
}

// Makieta formularza zgłoszenia w aplikacji (`/report`) - nie przycisku w programie pocztowym (tego jeszcze nie ma, D-249).
function MiniReport() {
  return (
    <div className="space-y-2" aria-hidden="true">
      <div className="flex items-center gap-2 text-xs font-bold text-white">
        <Flag size={13} className="text-[#FF8A80]" /> Zgłoś podejrzaną wiadomość
      </div>
      <div className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-[#A8AFC2]">Temat: Faktura do zapłaty</div>
      <div className="inline-flex rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white">Zgłoś wiadomość</div>
    </div>
  );
}

function MiniChart() {
  return (
    <div aria-hidden="true">
      <p className="text-2xl font-extrabold text-white">
        78% <span className="text-xs font-bold text-[#7FE0C3]">ukończenia</span>
      </p>
      <svg viewBox="0 0 200 60" className="mt-2 h-14 w-full" preserveAspectRatio="none">
        <path d="M0 52 L30 46 L60 48 L90 36 L120 30 L150 22 L180 14 L200 10" fill="none" stroke="#6C5CE7" strokeWidth="3" strokeLinecap="round" />
        <path d="M0 52 L30 46 L60 48 L90 36 L120 30 L150 22 L180 14 L200 10 L200 60 L0 60 Z" fill="rgba(108,92,231,.18)" />
      </svg>
    </div>
  );
}

// Symulacje i zgłaszanie bez „Wkrótce” od D-249 (moduły działają; domena nadawcy kampanii - warunek publicznego startu, docs/deploy-test.md).
const PRODUCT = [
  { title: 'Szkolenia jak gra', text: 'Scena, decyzje i lektor. 5-12 minut, punkty XP i odznaki, certyfikat za ścieżkę.', mini: <MiniCase /> },
  { title: 'Symulacje phishingu', text: 'Kampanie e-mail w zaplanowanym oknie, dla działów albo osób.', mini: <MiniCalendar /> },
  { title: 'Zgłaszanie phishingu', text: 'Formularz zgłoszenia dla pracownika, skrzynka zgłoszeń dla IT.', mini: <MiniReport /> },
  { title: 'Dashboard i raport', text: 'Ukończenie według działów, trend i wskaźnik ryzyka - pod NIS2 i ISO 27001.', mini: <MiniChart /> },
];

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute left-1/2 top-[-200px] h-[600px] w-[1100px] -translate-x-1/2 rounded-full bg-accent/20 blur-[140px]" aria-hidden="true" />
      <div className={`${WRAP} relative flex flex-col items-center gap-7 pb-16 pt-16 text-center lg:pt-24`}>
        <Eyebrow>Platforma security awareness dla firm</Eyebrow>
        <h1 className="max-w-[900px] text-[42px] font-extrabold leading-[1.04] tracking-[-0.03em] text-white [text-wrap:balance] sm:text-[56px] lg:text-[66px]">
          Pracownicy, których nie da się <Accent>nabrać</Accent>.
        </h1>
        <p className={`max-w-[680px] text-lg sm:text-xl ${DARK.muted}`}>
          Krótkie szkolenia z cyberbezpieczeństwa, które zespół przechodzi jak grę, symulacje phishingu i raport, który pokażesz zarządowi
          i audytorowi.
        </p>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <ButtonLink href="#demo" className={BTN_LG}>
            Umów 20-minutowe demo <ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
          </ButtonLink>
          <ButtonLink href="#film" variant="secondary" className={`${BTN_LG} ${BTN_ON_DARK}`}>
            Zobacz film
          </ButtonLink>
        </div>
        <ul className={`flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-semibold ${DARK.muted}`}>
          {['Start w 1 dzień', 'Import zespołu z CSV', 'Dane w UE, zgodność z RODO'].map((fact) => (
            <li key={fact} className="inline-flex items-center gap-2">
              <Check size={16} strokeWidth={2.8} className="text-[#7FE0C3]" aria-hidden="true" />
              {fact}
            </li>
          ))}
        </ul>
      </div>

      <div id="produkt" className={`${WRAP} relative scroll-mt-20 pb-20 lg:pb-28`}>
        <h2 className="sr-only">Co jest w Unfooly</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PRODUCT.map((item) => (
            <article key={item.title} className={`${CARD} flex flex-col gap-4 p-5 text-left transition-colors duration-fast hover:border-white/25`}>
              <div className={`min-h-[120px] rounded-xl ${DARK.raised} p-3.5`}>{item.mini}</div>
              <div className="flex flex-col gap-1.5">
                <h3 className="text-[17px] font-bold text-white">
                  {item.title}
                </h3>
                <p className={`text-sm ${DARK.muted}`}>{item.text}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- Grywalizacja (podgląd po lewej) ---------- */

const LEADERS = [
  ['TW', 'Tomasz W.', 720],
  ['KL', 'Kasia L.', 610],
  ['AK', 'Anna K. (Ty)', 340],
] as const;

function GamificationMock() {
  return (
    <div className={`${CARD} p-5 shadow-[0_40px_100px_-50px_rgba(108,92,231,.7)]`} role="img" aria-label="Przykładowy ekran pracownika: następny moduł, poziom i ranking organizacji">
      <div className="flex items-center gap-1.5 border-b border-white/10 pb-3" aria-hidden="true">
        <i className="h-2.5 w-2.5 rounded-full bg-white/20" />
        <i className="h-2.5 w-2.5 rounded-full bg-white/20" />
        <i className="h-2.5 w-2.5 rounded-full bg-white/20" />
        <span className="ml-2 text-xs font-semibold text-[#A8AFC2]">Twoje szkolenia</span>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]" aria-hidden="true">
        <div className="rounded-xl bg-[#23232A] p-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#B8AEFF]">Następny moduł · 3 z 5</p>
          <p className="mt-1.5 text-lg font-extrabold text-white">Komunikatory i SMS-y</p>
          <div className="mt-3 h-1.5 rounded-full bg-white/10">
            <div className="h-1.5 w-1/3 rounded-full bg-accent" />
          </div>
          <p className="mt-3 inline-flex rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white">Kontynuuj moduł →</p>
        </div>
        <div className="rounded-xl border border-white/10 p-4">
          <p className="text-2xl font-extrabold text-white">Poziom 3</p>
          <p className="text-xs font-semibold text-[#B8AEFF]">Jeszcze 110 XP do poziomu 4</p>
          <div className="mt-3 flex gap-2">
            {['osiagniecie-pierwsza-sprawa', 'osiagniecie-najpierw-pytam-it', 'osiagniecie-cisza-na-linii'].map((file) => (
              // eslint-disable-next-line @next/next/no-img-element -- statyczna odznaka z public/achievements, ozdobna
              <img key={file} src={`/achievements/pl/${file}.webp`} alt="" width={36} height={36} className="h-9 w-9 rounded-full" />
            ))}
          </div>
        </div>
      </div>
      <ol className="mt-4 divide-y divide-white/10 rounded-xl border border-white/10" aria-hidden="true">
        {LEADERS.map(([initials, name, xp], index) => (
          <li key={name} className={`flex items-center gap-3 px-4 py-2.5 text-sm ${index === 2 ? 'bg-accent/15' : ''}`}>
            <span className="w-4 font-bold text-[#A8AFC2]">{index + 1}</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-white">{initials}</span>
            <span className="flex-1 font-semibold text-white">{name}</span>
            <span className="font-bold text-white [font-variant-numeric:tabular-nums]">{xp} XP</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function GamificationSection() {
  return (
    <section className="py-16 lg:py-24">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-16`}>
        <GamificationMock />
        <div className="flex flex-col gap-5">
          <Eyebrow>Szkolenia, które ludzie kończą</Eyebrow>
          <h2 className={H2}>
            Szkolenie jak <Accent>gra</Accent>, a nie obowiązkowa prezentacja
          </h2>
          <p className={LEAD}>
            Każdy moduł to krótka historia do rozwiązania: scena z biura, decyzje i lektor. Za ukończenie są punkty, poziomy i odznaki, więc
            ludzie chętnie wracają.
          </p>
          <Checks
            items={[
              'Moduły po 5-12 minut, także na telefonie',
              'Poziomy, odznaki i ranking w firmie',
              'Ścieżki szkoleń z certyfikatem, który każdy sprawdzi po kodzie',
            ]}
          />
        </div>
      </div>
    </section>
  );
}

/* ---------- Raport (podgląd po prawej) ---------- */

function ReportMock() {
  return (
    <div className={`${CARD} p-5 shadow-[0_40px_100px_-50px_rgba(108,92,231,.7)]`} role="img" aria-label="Przykładowy raport: ukończenie szkoleń rośnie z kwartału na kwartał, ukończenie według działów">
      <div className="flex items-center justify-between border-b border-white/10 pb-3" aria-hidden="true">
        <span className="flex items-center gap-2 text-sm font-bold text-white">
          <BarChart3 size={16} className="text-[#B8AEFF]" /> Raport
        </span>
        <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-bold text-[#A8AFC2]">Kwartał</span>
      </div>
      <div className="mt-4" aria-hidden="true">
        <p className="text-xs font-semibold text-[#A8AFC2]">Ukończenie szkoleń obowiązkowych</p>
        <p className="text-3xl font-extrabold text-white">
          78% <span className="text-sm font-bold text-[#7FE0C3]">+12 pkt</span>
        </p>
        <svg viewBox="0 0 400 120" className="mt-3 h-32 w-full" preserveAspectRatio="none">
          {[30, 60, 90].map((y) => (
            <line key={y} x1="0" x2="400" y1={y} y2={y} stroke="rgba(255,255,255,.08)" />
          ))}
          <path d="M0 100 L60 92 L120 95 L180 74 L240 66 L300 46 L360 34 L400 24 L400 120 L0 120 Z" fill="rgba(108,92,231,.2)" />
          <path d="M0 100 L60 92 L120 95 L180 74 L240 66 L300 46 L360 34 L400 24" fill="none" stroke="#9D90FF" strokeWidth="3" strokeLinecap="round" />
          <circle cx="400" cy="24" r="5" fill="#9D90FF" />
        </svg>
        <div className="mt-4 space-y-2.5">
          {[
            ['IT', 100],
            ['Finanse', 88],
            ['Sprzedaż', 64],
          ].map(([name, value]) => (
            <div key={name} className="grid grid-cols-[80px_minmax(0,1fr)_40px] items-center gap-3 text-xs font-semibold text-white">
              <span>{name}</span>
              <span className="h-1.5 rounded-full bg-white/10">
                <span className={`block h-1.5 rounded-full ${Number(value) >= 80 ? 'bg-[#1E9E6A]' : 'bg-[#C77C0F]'}`} style={{ width: `${value}%` }} />
              </span>
              <span className="text-right [font-variant-numeric:tabular-nums]">{value}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ReportsSection() {
  return (
    <section id="raporty" className="scroll-mt-20 py-16 lg:py-24">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16`}>
        <div className="flex flex-col gap-5">
          <Eyebrow>Raporty</Eyebrow>
          <h2 className={H2}>
            Raport, który <Accent>pokażesz zarządowi</Accent>
          </h2>
          <p className={LEAD}>
            Dashboard pokazuje ukończenie w czasie rzeczywistym, zaległości według działów i trend. Raport pobierasz jednym kliknięciem.
          </p>
          <Checks
            items={[
              'Kto ukończył, kto ma zaległości - według działów',
              'Wskaźnik ryzyka organizacji z trendem i grupy ryzyka',
              'Eksport raportu dla zarządu, audytora i ubezpieczyciela',
            ]}
          />
          <ButtonLink href="#demo" className={`${BTN_LG} self-start`}>
            Umów demo <ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
          </ButtonLink>
        </div>
        <ReportMock />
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

/* ---------- Automatyzacja (diagram) ---------- */

const HUB = [
  { label: 'Import CSV', angle: -90 },
  { label: 'Kursy i ścieżki', angle: -30 },
  { label: 'Przypomnienia', angle: 30 },
  { label: 'Raporty', angle: 90 },
  { label: 'Zgłoszenia', angle: 150 },
  { label: 'Kampanie', angle: 210 },
];

function HubDiagram() {
  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[420px]"
      role="img"
      aria-label="Unfooly łączy import zespołu, kursy i ścieżki szkoleń, przypomnienia, raporty, zgłoszenia i kampanie phishingowe"
    >
      <svg viewBox="0 0 400 400" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <circle cx="200" cy="200" r="150" fill="none" stroke="rgba(108,92,231,.35)" strokeWidth="2" strokeDasharray="4 8" />
        {HUB.map(({ angle }) => {
          const rad = (angle * Math.PI) / 180;
          return <line key={angle} x1="200" y1="200" x2={200 + 150 * Math.cos(rad)} y2={200 + 150 * Math.sin(rad)} stroke="rgba(255,255,255,.08)" />;
        })}
      </svg>
      <div className="absolute left-1/2 top-1/2 flex h-24 w-24 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-accent text-lg font-extrabold text-white shadow-[0_0_60px_-5px_rgba(108,92,231,.8)]" aria-hidden="true">
        Unfooly
      </div>
      {HUB.map(({ label, angle }) => {
        const rad = (angle * Math.PI) / 180;
        return (
          <span
            key={label}
            aria-hidden="true"
            // Na wąskim ekranie mniejsza czcionka - etykiety po bokach nie wychodzą poza ekran 360 px.
            className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-2xl border border-accent/50 bg-[#1E1A3A] px-2.5 py-1 text-[11px] font-bold leading-tight text-white sm:px-3 sm:py-1.5 sm:text-xs"
            style={{ left: `${50 + 37.5 * Math.cos(rad)}%`, top: `${50 + 37.5 * Math.sin(rad)}%` }}
          >
            {label}
          </span>
        );
      })}
    </div>
  );
}

export function AutomationSection() {
  return (
    <section id="jak" className="scroll-mt-20 py-16 lg:py-24">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16`}>
        <div className="flex flex-col gap-5">
          <Eyebrow>Dla administratora</Eyebrow>
          <h2 className={H2}>
            Program szkoleń <Accent>bez ręcznej pracy</Accent>
          </h2>
          <p className={LEAD}>
            Wgrywasz zespół, wybierasz kursy albo ścieżkę i termin. Platforma przypisuje szkolenia, sama przypomina o terminie i pokazuje, kto
            ma zaległości - bez arkuszy i list obecności.
          </p>
          <Checks
            items={[
              'Import zespołu z CSV albo zaproszenia e-mailem',
              'Kursy i ścieżki z terminem, przypomnienia e-mailem przed terminem i po nim',
              'Reakcje automatyczne: kurs po kliknięciu w symulację, ścieżka dla nowych osób',
            ]}
          />
        </div>
        <HubDiagram />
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
              <p className="text-[26px] font-extrabold tracking-[-0.02em] text-[#B8AEFF]">Wycena indywidualna</p>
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

/* ---------- Zakończenie i stopka ---------- */

export function FinalCta() {
  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 bottom-[-160px] mx-auto h-[360px] max-w-[1100px] rounded-full bg-accent/25 blur-[140px]" aria-hidden="true" />
      <div className={`${WRAP} relative flex flex-col items-start gap-6 py-20 lg:flex-row lg:items-center lg:justify-between lg:py-28`}>
        <h2 className={`${H2} max-w-[640px]`}>
          Chroń najczęstszy cel ataku: <Accent>ludzi</Accent>
        </h2>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <ButtonLink href="#demo" className={BTN_LG}>
            Umów demo <ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
          </ButtonLink>
          <ButtonLink href="/register" variant="secondary" className={`${BTN_LG} ${BTN_ON_DARK}`}>
            Załóż konto firmy
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className={`border-t border-white/10 py-10 text-sm ${DARK.muted}`}>
      <div className={`${WRAP} flex flex-col gap-6 md:flex-row md:items-center md:justify-between`}>
        <div className="flex flex-col items-start gap-1.5">
          <Logo variant="white" height={28} />
          <span>
            <span translate="no">Unfooly</span> (an-FU-li): nie do nabrania.
          </span>
        </div>
        <nav aria-label="Stopka" className="flex flex-wrap gap-x-5 gap-y-2 font-semibold">
          {[
            ['#produkt', 'Produkt'],
            ['#cennik', 'Cennik'],
            ['#demo', 'Kontakt'],
            ['/regulamin', 'Regulamin'],
            ['/polityka-prywatnosci', 'Polityka prywatności'],
            ['/bezpieczenstwo', 'Bezpieczeństwo'],
          ].map(([href, label]) => (
            <a key={href} href={href} className="text-[#A8AFC2] hover:text-white hover:underline">
              {label}
            </a>
          ))}
        </nav>
        <span>© {formatYear()} Unfooly</span>
      </div>
    </footer>
  );
}
