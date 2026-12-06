import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';
import { homePathForRole } from '@/lib/home-path';
import { socialMetadata } from '@/lib/site-metadata';
import { comingSoonEnabled } from '@/lib/coming-soon';
import { landingLocale } from '@/lib/landing-locale';
import ComingSoon, { COMING_SOON_TEXT } from './_coming-soon/ComingSoon';
import {
  ComplianceSection,
  DemoBand,
  Hero,
  LandingFooter,
  LandingNav,
  PricingSection,
  StartSection,
  ThreeThingsSection,
} from './_landing/sections';
import FilmSection from './_landing/FilmSection';

const TITLE = 'Unfooly — szkolenia z cyberbezpieczeństwa i symulacje phishingu dla firm';
const DESCRIPTION =
  'Unfooly: krótkie szkolenia security awareness, symulacje phishingu i raporty pod NIS2 i ISO 27001. Start w jeden dzień.';

export function generateMetadata(): Metadata {
  // Strona „w budowie” (D-157): tytuł karty i opis w języku przeglądarki, ale podgląd linku (og:/twitter:) ogólny, jak bez flagi.
  const comingSoon = comingSoonEnabled() ? COMING_SOON_TEXT[landingLocale()] : null;
  return {
    title: { absolute: comingSoon?.title ?? TITLE },
    description: comingSoon?.description ?? DESCRIPTION,
    alternates: { canonical: '/' },
    // Wspólna grafika podglądu linku serwisu (D-126), z tytułem i opisem strony głównej.
    ...socialMetadata({ title: TITLE, description: DESCRIPTION, url: '/' }),
  };
}

export default function HomePage() {
  // Strona publiczna, ale zalogowany użytkownik nie potrzebuje reklamy -
  // kierujemy go do jego panelu. To wyłącznie UX (middleware nie obejmuje
  // "/"): decyzja z payloadu JWT bez weryfikacji podpisu, a prawdziwa
  // kontrola dostępu i tak działa na /dashboard i /courses. Sama obecność
  // refresh tokena wystarcza - middleware odświeży wygasły access token.
  const store = cookies();
  if (store.get(REFRESH_TOKEN_COOKIE)?.value) {
    const accessToken = store.get(ACCESS_TOKEN_COOKIE)?.value;
    const role = accessToken ? decodeJwtPayload(accessToken)?.role : undefined;
    // Ta sama tabela co po zalogowaniu (lib/home-path.ts).
    redirect(homePathForRole(role));
  }

  if (comingSoonEnabled()) return <ComingSoon locale={landingLocale()} />;

  return (
    // Paleta „fiolet” (D-257, makieta 00): ciemny motyw aplikacji na całej stronie - tokeny (bg-paper, bg-surface, text-muted, text-lilac)
    // dają kolory palety, przyciski i formularz demo wyglądają jak w panelu.
    <div data-theme="dark" className="min-h-screen bg-paper text-ink">
      <LandingNav />
      <main>
        <Hero />
        <ThreeThingsSection />
        <FilmSection />
        <StartSection />
        <ComplianceSection />
        <PricingSection />
        <DemoBand />
      </main>
      <LandingFooter />
    </div>
  );
}
