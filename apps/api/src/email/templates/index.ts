// Szablony e-mail żyją w kodzie (nie w panelu dostawcy) - dzięki temu treść
// jest wersjonowana i testowana razem z resztą aplikacji. Wartości z
// templateData mogą pochodzić od użytkownika (imię, nazwa organizacji), więc
// KAŻDA jest escapowana przed wstawieniem do HTML.
import { displayName } from '../display-name';

export interface RenderedEmail {
  html: string;
  text: string;
}

const PRODUCT_NAME = 'Unfooly';

// Zdania ostrzegawcze w mailach do osoby trzeciej (nazwa organizacji pochodzi od obcej strony i nie może uchodzić za treść od nas).
const CLAIM_WARNING =
  'Kliknij tylko, jeśli to Ty rejestrowałeś/-aś organizację. Kliknięcie unieważni zaproszenie do innej firmy, jeśli takie masz.';
const NOTICE_WARNING = 'Ta wiadomość nie zawiera linków i nie wymaga żadnej akcji. Nie podawaj nikomu żadnych danych w odpowiedzi na nią.';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LOGO_PATH = '/brand/png/unfooly-wordmark-1600.png';
// Proporcje pliku wordmark (855 x 278) - stałe wymiary, bo klienci pocztowi
// nie skalują obrazków z CSS.
const LOGO_WIDTH = 110;
const LOGO_HEIGHT = 36;

export interface TemplateOptions {
  // Publiczny adres aplikacji (FRONTEND_URL) - logo jest serwowane jako PNG
  // z public/brand aplikacji web (klienci pocztowi często nie renderują SVG).
  assetBaseUrl?: string;
}

function layout(
  title: string,
  bodyHtml: string,
  button?: { label: string; url: string },
  options: TemplateOptions = {},
): string {
  const base = options.assetBaseUrl?.replace(/\/+$/, '');
  // Bez publicznego adresu (np. lokalny dev) obrazek i tak by się nie załadował,
  // więc zostaje tekstowy wordmark. Kolor marki (D-257): kropka #8B5CF6; tło przycisku #7C4DEE - biały na #8B5CF6 miałby 4,23:1 (< AA),
  // na #7C4DEE ma 5,06:1.
  const brand = base
    ? `<img src="${escapeHtml(base + LOGO_PATH)}" alt="${escapeHtml(PRODUCT_NAME)}" width="${LOGO_WIDTH}" height="${LOGO_HEIGHT}" style="display:block;border:0;height:${LOGO_HEIGHT}px;width:${LOGO_WIDTH}px">`
    : `<span style="font-size:22px;font-weight:800;letter-spacing:-0.02em;color:#131313">${escapeHtml(PRODUCT_NAME.toLowerCase())}<span style="color:#8B5CF6">.</span></span>`;
  const cta = button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#7C4DEE;color:#ffffff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700;font-size:14px">${escapeHtml(button.label)}</a></p>` +
      `<p style="color:#6F6F6B;font-size:13px;line-height:1.5">Jeśli przycisk nie działa, skopiuj ten adres do przeglądarki:<br><a href="${escapeHtml(button.url)}" style="color:#3F32B5;word-break:break-all">${escapeHtml(button.url)}</a></p>`
    : '';
  return (
    `<div style="background:#F6F6F4;padding:32px 16px;font-family:'Plus Jakarta Sans',-apple-system,'Segoe UI',Arial,sans-serif;color:#131313">` +
    `<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #E6E6E2;border-radius:16px;padding:32px">` +
    `<div style="margin-bottom:24px">${brand}</div>` +
    `<h2 style="font-size:20px;font-weight:800;letter-spacing:-0.01em;margin:0 0 12px">${escapeHtml(title)}</h2>` +
    `<div style="font-size:14px;line-height:1.5">${bodyHtml}</div>${cta}` +
    `<p style="color:#9A9A96;font-size:12px;margin:32px 0 0;border-top:1px solid #E6E6E2;padding-top:16px">Jeśli to nie Ty zainicjowałeś/aś tę wiadomość, zignoruj ją.</p>` +
    `</div></div>`
  );
}

// Wersja tekstowa nie jest escapowana jak HTML, więc znaki nowej linii/sterujące
// z danych użytkownika mogłyby złamać układ wiadomości - zamieniamy je na spacje.
function plain(value: unknown): string {
  // Zamierzone dopasowanie znaków sterujących (to jest cel tej funkcji).
  // eslint-disable-next-line no-control-regex
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
}

type Renderer = (data: Record<string, unknown>, options: TemplateOptions) => RenderedEmail;

const renderers: Record<string, Renderer> = {
  'email-verification': (data, options) => ({
    html: layout(
      'Potwierdź swój adres e-mail',
      '<p>Dziękujemy za rejestrację. Kliknij przycisk, aby potwierdzić adres e-mail i aktywować konto. Link jest ważny 24 godziny.</p>',
      { label: 'Potwierdź adres e-mail', url: String(data.verificationUrl) }, options,
    ),
    text: `Potwierdź adres e-mail (link ważny 24 godziny): ${String(data.verificationUrl)}`,
  }),
  'password-reset': (data, options) => ({
    html: layout(
      'Reset hasła',
      '<p>Otrzymaliśmy prośbę o zresetowanie hasła. Link jest ważny 1 godzinę i można go użyć tylko raz.</p>',
      { label: 'Ustaw nowe hasło', url: String(data.resetUrl) }, options,
    ),
    text: `Reset hasła (link ważny 1 godzinę): ${String(data.resetUrl)}`,
  }),
  // Rejestracja firmy: jeden link = potwierdzenie skrzynki + ustawienie hasła.
  'registration-activation': (data, options) => ({
    html: layout(
      'Potwierdź adres e-mail i ustaw hasło',
      (data.organizationName
        ? `<p>Ten adres e-mail podano przy rejestracji firmy <strong>${escapeHtml(data.organizationName)}</strong> w Unfooly. Jeśli to Ty, kliknij przycisk, aby potwierdzić adres i ustawić hasło do konta. Link jest ważny 24 godziny.</p>` +
          '<p>Jeśli nie rejestrowałeś(-aś) tej firmy, zignoruj tę wiadomość - bez kliknięcia w link konto pozostanie nieaktywne.</p>'
        : '<p>Dziękujemy za rejestrację firmy w Unfooly. Kliknij przycisk, aby potwierdzić adres e-mail i ustawić hasło do konta. Link jest ważny 24 godziny.</p>'),
      { label: 'Potwierdź adres i ustaw hasło', url: String(data.activationUrl) },
      options,
    ),
    text: data.organizationName
      ? `Ten adres e-mail podano przy rejestracji firmy ${String(data.organizationName)} w Unfooly. Jeśli to Ty, potwierdź adres i ustaw hasło (link ważny 24 godziny): ${String(data.activationUrl)}. Jeśli nie rejestrowałeś(-aś) tej firmy, zignoruj wiadomość.`
      : `Potwierdź adres e-mail i ustaw hasło (link ważny 24 godziny): ${String(data.activationUrl)}`,
  }),
  // Rejestracja na adres, który ma już konto: mail do WŁAŚCICIELA adresu (w UI
  // nic się nie zmienia - anty-enumeracja). Nie zawiera żadnych danych z
  // formularza atakującego, tylko linki do logowania i resetu hasła.
  'registration-existing-account': (data, options) => ({
    html: layout(
      'Ktoś próbował zarejestrować konto na Twój adres',
      '<p>Ktoś (być może Ty) próbował zarejestrować organizację, używając tego adresu e-mail, ale konto już istnieje. ' +
        'Nic się nie zmieniło. Jeśli to Ty, zaloguj się. Jeśli nie pamiętasz hasła, użyj opcji „Nie pamiętasz hasła?”: ' +
        `<a href="${escapeHtml(data.forgotPasswordUrl)}" style="color:#3F32B5">${escapeHtml(data.forgotPasswordUrl)}</a>.</p>`,
      { label: 'Przejdź do logowania', url: String(data.loginUrl) },
      options,
    ),
    text: `Ktoś próbował zarejestrować konto na Twój adres, ale konto już istnieje. Zaloguj się: ${String(data.loginUrl)} lub zresetuj hasło: ${String(data.forgotPasswordUrl)}`,
  }),
  // Rejestracja firmy na adres, który ma nieaktywowane zaproszenie do innej organizacji: link potwierdza skrzynkę rejestrującego i
  // dopiero jego kliknięcie przejmuje adres. Bez kliknięcia w 24 h nic się nie dzieje (można zignorować).
  // Nazwa organizacji pochodzi od OBCEJ strony (rejestrującego), więc jest przycinana do 50 znaków i oczyszczana (displayName), a treść
  // mówi wprost, co zrobi kliknięcie.
  'registration-claim': (data, options) => ({
    html: layout(
      'Potwierdź rejestrację firmy',
      `<p>Ktoś (być może Ty) zarejestrował organizację <strong>${escapeHtml(displayName(data.organizationName))}</strong> w Unfooly, używając tego adresu e-mail. ` +
        'Jeśli to Ty, potwierdź adres przyciskiem poniżej (link ważny 24 godziny) - w następnym mailu ustawisz hasło.</p>' +
        `<p><strong>${escapeHtml(CLAIM_WARNING)}</strong> Jeśli to nie Ty, zignoruj tę wiadomość: nic się nie zmieni.</p>`,
      { label: 'Potwierdź adres e-mail', url: String(data.claimUrl) },
      options,
    ),
    text: `Ktoś (być może Ty) zarejestrował organizację ${displayName(data.organizationName)} w Unfooly, używając tego adresu e-mail. Jeśli to Ty, potwierdź adres (link ważny 24 godziny): ${String(data.claimUrl)}. ${CLAIM_WARNING} Jeśli to nie Ty, zignoruj wiadomość.`,
  }),
  // Ktoś (administrator organizacji) próbował dodać do niej adres, który ma już konto na platformie: mail do WŁAŚCICIELA adresu.
  // Administrator niczego o tym nie widzi (anty-enumeracja) - dla niego zaproszenie wygląda na wysłane. Bez linków i bez danych
  // osoby zapraszającej: tylko nazwa organizacji, żeby właściciel mógł rozpoznać pomyłkę.
  // Nazwa organizacji jest od OBCEJ strony: przycięta do 50 znaków i oczyszczona (displayName), jak w `registration-claim`.
  'invite-address-taken': (data, options) => {
    const name = displayName(data.organizationName);
    return {
      html: layout(
        'Ktoś próbował dodać Cię do organizacji',
        (name
          ? `<p>Ktoś próbował dodać Twój adres e-mail do organizacji <strong>${escapeHtml(name)}</strong> w Unfooly. `
          : '<p>Ktoś próbował dodać Twój adres e-mail do organizacji w Unfooly. ') +
          'Nic się nie zmieniło i nie musisz nic robić. Jeśli to pomyłka, zignoruj tę wiadomość.</p>' +
          `<p>${escapeHtml(NOTICE_WARNING)}</p>`,
        undefined,
        options,
      ),
      text: `${name ? `Ktoś próbował dodać Twój adres e-mail do organizacji ${name} w Unfooly.` : 'Ktoś próbował dodać Twój adres e-mail do organizacji w Unfooly.'} Nic się nie zmieniło. Jeśli to pomyłka, zignoruj tę wiadomość. ${NOTICE_WARNING}`,
    };
  },
  'demo-request': (data, options) => ({
    html: layout(
      'Nowa prośba o demo',
      `<p>Służbowy e-mail: <strong>${escapeHtml(data.email)}</strong><br>Liczba pracowników: <strong>${escapeHtml(data.employeeCount)}</strong></p>` +
        '<p>Odpisz w ciągu 1 dnia roboczego.</p>',
      undefined,
      options,
    ),
    text: `Nowa prośba o demo. E-mail: ${plain(data.email)}, liczba pracowników: ${plain(data.employeeCount)}`,
  }),
  // Ostrzeżenie w 7. dniu: organizacja nadal czeka na weryfikację domeny i
  // zostanie usunięta razem z danymi w 14. dniu od rejestracji.
  'pending-organization-warning': (data, options) => {
    const org = plain(data.organizationName ?? 'Twoja organizacja');
    const deleteOn = plain(data.deleteOn ?? '');
    return {
      html: layout(
        'Dokończ weryfikację domeny',
        `<p>Organizacja <strong>${escapeHtml(org)}</strong> nadal czeka na weryfikację domeny e-mail. ` +
          `Jeśli nie zostanie dokończona do <strong>${escapeHtml(deleteOn)}</strong>, organizacja i wszystkie jej dane zostaną trwale usunięte.</p>` +
          '<p>Zaloguj się i dodaj rekord DNS wskazany na ekranie weryfikacji. Jeśli nie ustawiono jeszcze hasła, użyj opcji „Nie pamiętasz hasła?”.</p>',
        { label: 'Dokończ weryfikację', url: String(data.loginUrl) },
        options,
      ),
      text: `Organizacja ${org} nadal czeka na weryfikację domeny e-mail. Bez weryfikacji do ${deleteOn} zostanie usunięta wraz z danymi. Zaloguj się: ${String(data.loginUrl)}`,
    };
  },
  // Zbiorcze powiadomienie adminów o nowych zgłoszeniach podejrzanych wiadomości (max 1 mail / 15 min na organizację).
  // Celowo BEZ treści zgłoszeń, nadawców i danych zgłaszających - mail idzie zewnętrznym dostawcą; szczegóły są w aplikacji.
  'threat-report-notification': (data, options) => {
    const org = plain(data.organizationName ?? 'Twoja organizacja');
    const count = Math.max(1, Math.floor(Number(data.count) || 1));
    const what = count === 1 ? 'Pracownik zgłosił podejrzaną wiadomość' : `Pracownicy zgłosili podejrzane wiadomości (${count})`;
    return {
      html: layout(
        'Nowe zgłoszenia podejrzanych wiadomości',
        `<p>${escapeHtml(what)} w organizacji <strong>${escapeHtml(org)}</strong>. Szczegóły i decyzję o statusie znajdziesz w skrzynce zgłoszeń po zalogowaniu.</p>` +
          '<p>Ze względów bezpieczeństwa ta wiadomość nie zawiera treści zgłoszeń.</p>',
        { label: 'Otwórz skrzynkę zgłoszeń', url: String(data.reportsUrl) },
        options,
      ),
      text: `${what} w organizacji ${org}. Otwórz skrzynkę zgłoszeń (wiadomość nie zawiera treści zgłoszeń): ${String(data.reportsUrl)}`,
    };
  },
  // Przypomnienie o terminie szkolenia (D-233): przed terminem albo dzień po nim. Tytuł kursu pochodzi z katalogu treści (nie od
  // użytkownika), ale i tak jest escapowany jak każde pole.
  'training-reminder': (data, options) => {
    const course = plain(data.courseTitle ?? 'szkolenie');
    const due = plain(data.dueDate ?? '');
    const greeting = data.firstName ? `Cześć ${plain(data.firstName)}, ` : '';
    const overdue = data.kind === 'OVERDUE';
    const title = overdue ? 'Minął termin szkolenia' : data.kind === 'DUE_TOMORROW' ? 'Jutro mija termin szkolenia' : 'Przypomnienie o terminie szkolenia';
    const minutes = Math.floor(Number(data.durationMinutes));
    const length = Number.isFinite(minutes) && minutes > 0 ? ` Zajmie około ${minutes} min.` : '';
    const body = overdue
      ? `termin ukończenia szkolenia „${course}” minął ${due}. Ukończ je jak najszybciej.${length}`
      : `szkolenie „${course}” trzeba ukończyć do ${due}.${length}`;
    const sentence = greeting ? body : body.charAt(0).toUpperCase() + body.slice(1);
    return {
      html: layout(title, `<p>${escapeHtml(greeting + sentence)}</p>`, { label: 'Przejdź do szkoleń', url: String(data.coursesUrl) }, options),
      text: `${greeting}${sentence} Przejdź do szkoleń: ${String(data.coursesUrl)}`,
    };
  },
  // Reakcja automatyczna „Zaległe szkolenia” (D-244, zbiorczo D-248): JEDEN mail z listą zaległych kursów osoby. Neutralna treść jak
  // `training-reminder` (bez wzmianki o symulacjach). Lista z katalogu treści, i tak escapowana; najwyżej 20 pozycji (reszta jako „i N innych”).
  'training-overdue-digest': (data, options) => {
    const greeting = data.firstName ? `Cześć ${plain(data.firstName)}, ` : '';
    const capitalize = (text: string) => (greeting ? text : text.charAt(0).toUpperCase() + text.slice(1));
    const all = Array.isArray(data.courses) ? (data.courses as { title?: unknown; dueDate?: unknown }[]) : [];
    const tail = 'Ukończ je jak najszybciej.';
    const cta = { label: 'Przejdź do szkoleń', url: String(data.coursesUrl) };
    if (all.length <= 1) {
      const course = all[0] ?? {};
      const sentence = capitalize(`minął termin ukończenia szkolenia „${plain(course.title ?? 'szkolenie')}” (${plain(course.dueDate ?? '')}).`);
      return {
        html: layout('Minął termin szkolenia', `<p>${escapeHtml(`${greeting}${sentence} ${tail}`)}</p>`, cta, options),
        text: `${greeting}${sentence} ${tail} Przejdź do szkoleń: ${cta.url}`,
      };
    }
    const shown = all.slice(0, 20).map((course) => `„${plain(course.title ?? 'szkolenie')}” - termin minął ${plain(course.dueDate ?? '')}`);
    // „i jeszcze N” - bez odmiany liczebnika (inne/innych).
    const items = all.length > shown.length ? [...shown, `i jeszcze ${all.length - shown.length}`] : shown;
    const sentence = capitalize(`minęły terminy ukończenia ${all.length} szkoleń:`);
    return {
      html: layout(
        'Minęły terminy szkoleń',
        `<p>${escapeHtml(greeting + sentence)}</p><ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul><p>${escapeHtml(tail)}</p>`,
        cta,
        options,
      ),
      text: `${greeting}${sentence} ${items.join('; ')}. ${tail} Przejdź do szkoleń: ${cta.url}`,
    };
  },
  // Reakcja automatyczna „Powtórne kliknięcie” (D-244): mail do administratorów organizacji. Celowo WYŁĄCZNIE liczba osób i link do
  // dashboardu - bez imion, e-maili i nazw kampanii (lista osób tylko za bramką wyników osobowych z dziennikiem wglądów).
  'risk-group-reaction-admin': (data, options) => {
    // Liczba po progu karty (D-244, decyzja właściciela 2026-12-02): null/brak = poniżej progu => „mniej niż N osoby” (bez dokładnej liczby).
    const raw = data.count === null || data.count === undefined ? null : Math.floor(Number(data.count));
    const minCount = Math.max(2, Math.floor(Number(data.minCount) || 3));
    let sentence: string;
    if (raw === null || !Number.isFinite(raw) || raw < minCount) {
      sentence = `Mniej niż ${minCount} osoby z grupy powtórnych kliknięć dostały kurs (reakcja automatyczna).`;
    } else {
      const few = raw % 10 >= 2 && raw % 10 <= 4 && (raw % 100 < 12 || raw % 100 > 14);
      sentence = `${raw} ${few ? 'osoby' : 'osób'} z grupy powtórnych kliknięć ${few ? 'dostały' : 'dostało'} kurs (reakcja automatyczna).`;
    }
    return {
      html: layout(
        'Reakcja automatyczna: kurs dla grupy ryzyka',
        `<p>${escapeHtml(sentence)}</p><p>Szczegóły grup znajdziesz na dashboardzie. Ze względów prywatności ta wiadomość nie zawiera danych osób.</p>`,
        { label: 'Otwórz dashboard', url: String(data.dashboardUrl) },
        options,
      ),
      text: `${sentence} Szczegóły grup znajdziesz na dashboardzie (wiadomość nie zawiera danych osób): ${String(data.dashboardUrl)}`,
    };
  },
  'user-invite': (data, options) => {
    const org = plain(data.organizationName ?? 'organizacji');
    const inviter = data.invitedBy ? plain(data.invitedBy) : null;
    const greeting = data.firstName ? `Cześć ${plain(data.firstName)}, ` : '';
    const who = inviter ? ` przez ${inviter}` : '';
    return {
      html: layout(
        `Dodano Cię do organizacji ${org}`,
        `<p>${escapeHtml(greeting)}Twoje konto w organizacji <strong>${escapeHtml(org)}</strong> zostało utworzone${escapeHtml(who)}. ` +
          'Ustaw hasło, aby aktywować konto i rozpocząć szkolenia. Link jest ważny 1 godzinę.</p>',
        { label: 'Aktywuj konto', url: String(data.activationUrl) }, options,
      ),
      text: `${greeting}Dodano Cię do organizacji ${org}${who}. Aktywuj konto (link ważny 1 godzinę): ${String(data.activationUrl)}`,
    };
  },
};

export function renderTemplate(
  templateName: string,
  data: Record<string, unknown>,
  options: TemplateOptions = {},
): RenderedEmail | null {
  const renderer = renderers[templateName];
  return renderer ? renderer(data, options) : null;
}
