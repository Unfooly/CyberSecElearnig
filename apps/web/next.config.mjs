import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// CSP stron dodatku Outlook (D-285), test: src/lib/outlook-addin.test.ts.
const OFFICE_JS_HOSTS = 'https://officeapis.public.onecdn.static.microsoft https://appsforoffice.microsoft.com';
const OUTLOOK_ADDIN_CSP = [
  `default-src 'none'`,
  `script-src 'self' ${OFFICE_JS_HOSTS}`,
  `style-src 'self'`,
  `img-src 'self' data:`,
  `font-src 'self'`,
  `connect-src 'self' ${OFFICE_JS_HOSTS}`,
  `base-uri 'none'`,
  `form-action 'none'`,
  `object-src 'none'`,
  `frame-ancestors 'self' https://*.office.com https://*.office365.com https://*.cloud.microsoft https://*.officeapps.live.com https://*.outlook.com https://outlook.live.com`,
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Bez nagłówka `X-Powered-By: Next.js` - nie zdradzamy technologii (m.in. stronie lądowania symulacji phishingowej, B-141).
  poweredByHeader: false,
  // Strony deweloperskie (dziś tylko dev/player-harness/page.dev.tsx, D-076) używają rozszerzenia `.dev.tsx` zamiast
  // zwykłego `.tsx` - bez NEXT_PUBLIC_DEV_HARNESS=1 NIE dopisujemy 'dev.tsx'/'dev.ts' do pageExtensions, więc Next
  // w ogóle NIE TRAKTUJE page.dev.tsx jako strony: trasa nie istnieje w grafie routingu, a jej fs.readFileSync
  // (czyta treść modułu wprost z packages/content, sekrety WŁĄCZNIE) nie jest osiągalny dla @vercel/nft
  // (output:'standalone' niżej) - silniejsza gwarancja niż runtime notFound() w samej stronie (który zostaje, jako
  // druga warstwa, na wypadek gdyby ktoś kiedyś zbudował z flagą przez pomyłkę): sam plik nie wchodzi do builda,
  // więc żaden traser nie ma czego skopiować do obrazu Dockera. Podstawowe rozszerzenia (tsx/ts/jsx/js) muszą
  // zostać wymienione jawnie - ustawienie tego pola NADPISUJE domyślną listę Next.js, nie dodaje do niej;
  // page.tsx/layout.tsx/route.ts/middleware.ts itd. nadal pasują przez te podstawowe rozszerzenia niezależnie od
  // flagi. Druga warstwa: Dockerfile i tak ma `RUN rm -rf packages/content/modules` po COPY .next/standalone -
  // ten wpis zostaje na wypadek, gdyby KIEDYŚ jakaś inna strona dev-only zaczęła czytać treść modułów, a ktoś
  // zapomniał dać jej rozszerzenia `.dev.`.
  pageExtensions: ['tsx', 'ts', 'jsx', 'js', ...(process.env.NEXT_PUBLIC_DEV_HARNESS === '1' ? ['dev.tsx', 'dev.ts'] : [])],
  // Minimalny, samodzielny output (.next/standalone) do obrazu Dockera -
  // znacząco mniejszy niż kopiowanie pełnego node_modules, ważne przy 1GB
  // RAM na VPS (mniej do wczytania/trzymania w pamięci procesu). Wymaga
  // outputFileTracingRoot w monorepo z npm workspaces - bez tego Next śledzi
  // zależności tylko od apps/web w dół i gubi pakiety hoistowane do root
  // node_modules (np. @cyberszkolo/shared).
  output: 'standalone',
  // Tokeny weryfikacji/resetu są w query (?token=) - bez Referrer-Policy mogłyby
  // wyciec w nagłówku Referer do zewnętrznych zasobów (np. avatar z obcego URL).
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      // Zakaz osadzania w ramce wszędzie poza stronami dodatku Outlook (/outlook/*, D-285): te osadza Outlook, a ich ochronę przed
      // obcą ramką daje frame-ancestors w ich CSP (X-Frame-Options nie umie wymienić dozwolonych domen).
      {
        source: '/:path((?!outlook/).*)',
        headers: [{ key: 'X-Frame-Options', value: 'DENY' }],
      },
      // Dokument bloku EMBEDDED_HTML jest osadzany przez NASZĄ stronę (iframe): jedyny wyjątek od DENY, tylko SAMEORIGIN (frame-ancestors
      // 'self' ustawia sama trasa). Reguła po globalnej, więc jej wartość wygrywa.
      {
        source: '/api/courses/:courseId/blocks/:blockId/embed',
        headers: [{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }],
      },
      // Dodatek „Zgłoś phishing” w Outlooku (D-285): statyczne strony z public/outlook i manifest. Middleware je pomija (matcher), więc
      // CSP jest tutaj: tylko własne pliki i Office.js z CDN Microsoftu, bez inline, bez eval. frame-ancestors zastępuje X-Frame-Options
      // (przeglądarki ignorują XFO, gdy jest frame-ancestors): Outlook w przeglądarce i nowy Outlook osadzają okienko w ramce.
      // Domeny Microsoftu - patrz docs/outlook-addin.md (sprawdzone na prawdziwym Outlooku przed włączeniem u klientów).
      {
        source: '/outlook/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: OUTLOOK_ADDIN_CSP },
          { key: 'Cache-Control', value: 'no-cache' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      // Strona lądowania symulacji: token w adresie i licznik kliknięć - nigdy w cache przeglądarki/pośredników.
      {
        source: '/t/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ];
  },
  experimental: {
    // W Next 14.2.x (wersja tego projektu) to nadal pole eksperymentalne -
    // dopiero w Next 15 przeniesione na najwyższy poziom configu. Sprawdź
    // przy podbijaniu wersji Next, czy nie trzeba tego przenieść.
    outputFileTracingRoot: path.join(__dirname, '../../'),
    // Router Cache klienta (fix/resume-po-wyjsciu): w Next 14.2 strona dynamiczna odwiedzona linkiem jest podawana z pamięci
    // przeglądarki przez 30 s - X w odtwarzaczu i od razu „Kontynuuj naukę” pokazywały kurs z postępem z pierwszego wejścia
    // (od początku), bo strona odtwarzacza (postęp z /start po stronie serwera) nie była pobierana ponownie. 0 = każda nawigacja
    // linkiem do strony dynamicznej pyta serwer (domyślne zachowanie Next 15); wstecz/dalej w przeglądarce dalej z pamięci.
    staleTimes: { dynamic: 0 },
  },
};

export default nextConfig;
