# Dodatek „Zgłoś phishing” w Outlooku

Decyzje: D-285 (API, token tylko do zgłaszania), D-286 (okienko, plik dodatku, panel). Wyjątek 11 od Zasady nr 1: `CLAUDE.md`.

## Jak to działa

1. Admin organizacji pobiera plik dodatku w **Ustawieniach organizacji → Przycisk „Zgłoś phishing” w Outlooku** (`/outlook/manifest.xml`)
   i wgrywa go w centrum administracyjnym Microsoft 365: **Ustawienia → Zintegrowane aplikacje → Przekaż aplikacje niestandardowe →
   Dodatek pakietu Office**, przypisuje go wszystkim albo wybranym osobom. Przycisk pojawia się w Outlooku do kilku godzin później.
2. Pracownik otwiera wiadomość i klika **Zgłoś phishing**. Za pierwszym razem: **Połącz z Unfooly** - okno na naszej domenie
   (`/outlook/connect.html`) z przyciskiem **Połącz dodatek**; token powstaje dopiero po tym kliknięciu i tylko w Outlooku. Okno korzysta
   z sesji panelu tylko, gdy pracownik był w panelu w ostatnich 15 minutach (ciasteczko `access_token`, bez odświeżania); zwykle - a w
   Outlooku desktopowym zawsze (okno ma własne ciasteczka) - poprosi o zalogowanie (`/login?po=outlook` wraca do okna łączenia).
3. Okienko (`/outlook/taskpane.html`) pokazuje podgląd (nadawca, temat, początek treści, informacja o nagłówkach), pracownik może dopisać
   komentarz i wysyła zgłoszenie. Wynik jak w formularzu w panelu („Brawo - to była symulacja!” albo „Dziękujemy za zgłoszenie”).
4. Zgłoszenie trafia do skrzynki zgłoszeń z oznaczeniem „z Outlooka”.

Obsługiwane klienty: Outlook w przeglądarce, nowy Outlook dla Windows, Outlook z Microsoft 365 (Windows, Mac). Stare wersje uruchamiające
dodatki w silniku IE11 (Outlook 2016/2019 bez Microsoft 365) pokazują komunikat, że ta wersja nie jest obsługiwana (`unsupported.js`).

Współdzielone komputery: zwykłe wylogowanie z panelu nie odłącza dodatku - na takim komputerze pracownik klika „Rozłącz” w okienku.

Odłączanie: „Rozłącz” w okienku dodatku, „Ustawienia konta → Dodatek „Zgłoś phishing” w Outlooku” (pojedyncze połączenia), „Odłącz u
wszystkich” w ustawieniach organizacji, „wyloguj wszędzie” i reset hasła.

## Konfiguracja serwera

- `FRONTEND_URL` (albo `SITE_URL`) musi być adresem `https://` tej instalacji - z niego powstają adresy w pliku dodatku i jego
  identyfikator (inny dla testu i produkcji). Bez poprawnego adresu `/outlook/manifest.xml` zwraca 503.
- Po zmianie przycisku, uprawnień albo adresów podbij `ADDIN_VERSION` w `apps/web/src/lib/outlook-manifest.ts` i wgraj plik ponownie.
- Ikony: `node scripts/outlook/render-icons.mjs` (z `apps/web/public/icon.svg`).

## Bezpieczeństwo (skrót)

- Strony `/outlook/*` to statyczne pliki z własną CSP (`next.config.mjs`): bez skryptów inline i eval, Office.js tylko z CDN Microsoftu,
  `frame-ancestors` z listą domen Microsoftu. Treść wiadomości trafia do strony wyłącznie jako tekst. Testy: `src/lib/outlook-addin.test.ts`.
- Token (90 dni, tylko zgłaszanie) leży w localStorage okienka; BFF (`/api/outlook/*`) przekazuje go do API w nagłówku i nie loguje.

## Checklista przed włączeniem u klientów (sprawdzenie na prawdziwym Outlooku)

Microsoft nie publikuje listy domen, które osadzają okienko dodatku, a CSP Office.js nie jest opisana - sprawdź na środowisku testowym
z kontem Microsoft 365 (wgranie pliku dla siebie: Outlook → Pobierz dodatki → Moje dodatki → Dodaj dodatek niestandardowy → Z pliku):

- [ ] Outlook w przeglądarce (outlook.office.com / outlook.cloud.microsoft): przycisk widoczny, okienko się ładuje (bez błędu ramki w konsoli).
- [ ] Nowy Outlook dla Windows.
- [ ] Klasyczny Outlook dla Windows (Microsoft 365).
- [ ] Outlook dla Mac.
- [ ] Połączenie: okno logowania, logowanie, powrót, „Połączono jako …”.
- [ ] Zgłoszenie prawdziwej wiadomości (z nagłówkami) i maila z symulacji (komunikat „Brawo”).
- [ ] „Rozłącz” i ponowne połączenie.
- [ ] Podrobiony host: z obcej strony `window.open('https://<adres>/outlook/connect.html?_host_Info=Outlook$Web$16.01$pl-PL$$$$0')`
      (zalogowany w panelu) - okno nie może przekazać tokenu obcej stronie (przycisk „Połącz dodatek” nie pojawia się albo wiadomość nie
      dociera; sprawdź w konsoli obcej strony nasłuch `message`).
- [ ] Zanotuj domeny, z których Outlook osadza okienko (DevTools: `location.ancestorOrigins` w ramce dodatku), i zawęź `frame-ancestors`.
- [ ] Konsola przeglądarki (F12 w Outlooku w przeglądarce): brak naruszeń CSP. Naruszenie = dopisz domenę w `OUTLOOK_ADDIN_CSP`
      (`next.config.mjs`) i w teście, z decyzją w D-286.
