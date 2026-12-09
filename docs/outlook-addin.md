# Dodatek „Zgłoś phishing” w Outlooku

Decyzje: D-285 (API, token tylko do zgłaszania), D-286 (okienko, plik dodatku, panel), D-288 („Sprawdź maila”). Wyjątek 11 od Zasady nr 1: `CLAUDE.md`.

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

**Sprawdź maila** (D-288, od wersji dodatku 1.1): drugi przycisk otwiera `/outlook/check.html`, które ocenia otwartą wiadomość regułami
**w okienku** (`public/outlook/mail-analysis.js`) - bez wysyłania treści (poza oceną AI na żądanie, niżej). Wynik: wysokie / średnie ryzyko albo
„Nie znalazłem typowych sygnałów” (nigdy „bezpieczny”) z listą powodów i przyciskiem „Zgłoś phishing”. Reguły:

- nagłówki - tylko PIERWSZY `Authentication-Results` (dopisuje go serwer odbiorcy; niższe mógł wpisać nadawca), bez komentarzy
  w nawiasach: `compauth=fail` albo `dmarc=fail` z wymuszeniem przy braku `compauth` (wysokie); `compauth=softfail`, `dmarc=fail` przy
  domenie bez wymuszania, SPF/DKIM fail (średnie); `Reply-To` do innej firmy (średnie; druga domena tej samej nazwy, np. firma.com
  i firma.pl, to ta sama firma);
- nadawca: domena łudząco podobna do marki albo domeny firmy użytkownika (cyfry/litery udające inne, jedna litera różnicy od 7 znaków,
  cyrylica/greka udające łacinkę - polskie znaki nie), oficjalna domena wklejona na początek obcej (`firma.pl.helpdesk.top`) - wysokie;
  ta sama nazwa w innej końcówce (`paypal.ws`, `firma.eu` przy `firma.pl` - typowe oszustwo „na prezesa”) i nazwa marki jako człon albo
  fragment obcej domeny (średnie); nazwa nadawcy z innym adresem (wysokie) albo z nazwą marki przy obcej domenie lub darmowej skrzynce
  („Microsoft Support <x@outlook.com>” - średnie). Oficjalne są wyłącznie domeny z listy marki i ich subdomeny, `.microsoft`, a dla
  dużych marek (`regional`) ta sama nazwa w końcówce kraju z listy UE/G7 (`google.de`, `amazon.co.uk`). Domena firmy użytkownika: tylko
  dokładnie ona. Druga domena kontrahenta w zwykłej końcówce (dostawca.pl i dostawca.com) to ta sama firma;
- linki (`<a>`, `<area>`, względem `<base href>`, po rozwinięciu Safe Links; linki przez Proofpoint/Mimecast/Barracuda pomijane, bo nie
  znamy celu): publiczny adres IP, `javascript:`, podobna domena (wysokie); skracacz, nazwa marki w obcej domenie (średnie); tekst linku
  z innym adresem niż cel (niskie - newslettery też tak robią). Adresy z sieci prywatnej (drukarka, intranet) bez sygnału;
- załączniki: pliki wykonywalne, HTML/SVG, podwójne rozszerzenie, znak odwracający kierunek tekstu (wysokie), makra (średnie), archiwa
  (niskie); jako „w treści” pomijane są tylko obrazki;
- treść (bez znaków niewidocznych): zmiana numeru konta do przelewów (średnie), pośpiech, groźba blokady, prośba o logowanie,
  pieniądze (niskie).

Poziom: wysokie przy sygnale wysokim albo dwóch średnich; średnie przy jednym średnim albo dwóch „punktach” niskich - niskie sygnały
treści liczą się razem jako jeden punkt, a dopiero trzy różne jako dwa (pojedyncze słowa są częste w stopkach, fakturach i newsletterach).
Gdy treści nie da się odczytać, okienko nie pokazuje oceny; po 20 s bez wyniku (`check-timeout.js`) pokazuje komunikat i „Zgłoś phishing”.
Maile z symulacji oceniane są jak każde inne (sprawdzenie nie zdradza testu). Przykłady, w tym zwykła poczta bez fałszywych alarmów:
`src/lib/outlook-mail-analysis.test.ts`. Lista marek i ich domen: `BRANDS` w `mail-analysis.js` - fałszywy alarm na prawdziwej domenie
marki = dopisz domenę tam i w teście.

**Ocena AI** (D-288, PR 2 i 3; domyślnie wyłączona): admin włącza ją w **Ustawieniach organizacji → Przycisk „Zgłoś phishing” w
Outlooku → Ocena AI w „Sprawdź maila”**. Okienko pokazuje wtedy przycisk **Oceń dokładniej (AI)** - tylko gdy dodatek jest połączony
(token z „Zgłoś phishing”) i `GET /api/outlook/me` zwraca `aiAnalysis: true`; samo otwarcie okienka nie wysyła treści. Po kliknięciu
okienko wysyła (`POST /api/outlook/analyze`) nadawcę, temat, treść tekstową (bez wersji tekstowej - tekst z HTML), nagłówki nadawcy
i uwierzytelnienia (ta sama lista co `pickAnalysisHeaders` w API, wybierana już w okienku - adresaci i trasy nie wychodzą) i do 30 linków
(pełny adres docelowy po Safe Links i `<base href>`, tekst do 200 znaków); całość przycięta do 90 kB JSON (limit ciała API to 100 kB,
liczony w bajtach). Poziom końcowy
to wyższy z reguł i AI (AI nie obniża), powody AI są osobno z oznaczeniem „może się mylić”. Limity (5 na osobę i 200 na
organizację na dobę, okna kroczące 24 h) i przełącznik egzekwuje API; komunikat z API trafia do okienka. „Zgłoś phishing” z okienka sprawdzenia otwiera
`taskpane.html?po-sprawdzeniu=1` i zgłoszenie idzie z `afterAnalysis: true` - w wynikach kampanii kolumna „W tym po sprawdzeniu
maila” i oznaczenie przy osobie; w ocenie ryzyka zgłoszenie liczy się zwyczajnie.

Ograniczenia (reguły widzą typowe oznaki, nie wszystko): gołe adresy w mailach tekstowych bez `<a>`, kody QR w obrazkach, przekierowania
przez domeny marek (`google.com/url?q=`), linki bez schematu (`//adres`) i linki przez Proofpoint/Mimecast/Barracuda (w organizacjach
z tymi filtrami ocena linków praktycznie nie działa); druga domena własnej firmy w innej końcówce daje sygnał średni (dopisanie domen
firmy przez admina - B-220; odpowiedź do dokładnie domeny firmy użytkownika nie jest sygnałem); przy bramce pocztowej przed Exchange (bez Enhanced
Filtering) pierwszy `Authentication-Results` opisuje bramkę. Stąd w okienku nigdy „bezpieczny”.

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
- [ ] „Sprawdź maila” (wersja 1.1): zwykły mail od współpracownika („Nie znalazłem typowych sygnałów”), newsletter znanej marki, mail
      z symulacji, mail ze spamu; nagłówki dostępne (brak dopisku o niepełnym sprawdzeniu); „Zgłoś phishing” z okienka sprawdzenia
      przechodzi do zgłoszenia.
- [ ] Ocena AI (umowa powierzenia z Anthropic zawarta, D-289): włączona w ustawieniach - przycisk „Oceń dokładniej (AI)” widoczny po połączeniu
      dodatku, wynik w kilkanaście sekund; wyłączona - przycisku nie ma; zgłoszenie maila z symulacji z okienka sprawdzenia widać w
      wynikach kampanii jako „po sprawdzeniu maila”.
- [ ] Podrobiony host: z obcej strony `window.open('https://<adres>/outlook/connect.html?_host_Info=Outlook$Web$16.01$pl-PL$$$$0')`
      (zalogowany w panelu) - okno nie może przekazać tokenu obcej stronie (przycisk „Połącz dodatek” nie pojawia się albo wiadomość nie
      dociera; sprawdź w konsoli obcej strony nasłuch `message`).
- [ ] Zanotuj domeny, z których Outlook osadza okienko (DevTools: `location.ancestorOrigins` w ramce dodatku), i zawęź `frame-ancestors`.
- [ ] Konsola przeglądarki (F12 w Outlooku w przeglądarce): brak naruszeń CSP. Naruszenie = dopisz domenę w `OUTLOOK_ADDIN_CSP`
      (`next.config.mjs`) i w teście, z decyzją w D-286.
