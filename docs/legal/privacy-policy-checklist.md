# Checklista: co musi obejmować polityka prywatności i regulamin

Dokument roboczy dla prawnika / inspektora ochrony danych (IOD). Wynika z tego, **co platforma faktycznie
przetwarza** (stan kodu po serii „Organizacja 1-6/7”), a nie z wzoru - każdą pozycję trzeba potwierdzić, uzupełnić
danymi administratora i odzwierciedlić w finalnym tekście. Nie jest poradą prawną.

Warunek startu publicznego (patrz `docs/deploy-test.md`, sekcja 9): strony `/regulamin`, `/polityka-prywatnosci`
i `/bezpieczenstwo` nie mogą mieć placeholderów `[DO UZUPEŁNIENIA]` ani `noindex`, a `LEGAL_DOCUMENT_VERSION`
(`packages/shared`) musi wskazywać finalną wersję.

## 1. Role stron (kluczowa decyzja do rozstrzygnięcia)

- [ ] **Kto jest administratorem, a kto podmiotem przetwarzającym.** Zwykle: dane pracowników klienta (postępy w
  szkoleniach, wyniki symulacji phishingowych) - klient jest administratorem, my podmiotem przetwarzającym
  (**umowa powierzenia, art. 28 RODO**, jako część regulaminu lub osobny załącznik); dane administratora konta i
  dane do faktury - my jesteśmy administratorem. Polityka i regulamin muszą to rozdzielać.
- [ ] Dane kontaktowe administratora, IOD (jeśli powołany), adres do żądań osób.

## 2. Jakie dane osobowe i firmowe przetwarzamy

| Kategoria | Skąd w kodzie | Uwagi do polityki |
|---|---|---|
| Imię, nazwisko, służbowy e-mail administratora | `users`, formularz rejestracji | rola: nasz administrator danych |
| Dane firmy do faktury: pełna nazwa, NIP, ulica, kod, miasto, kraj (PL) | `organization_billing_details` (RLS) | dane firmowe; przy jednoosobowej działalności mogą być danymi osobowymi |
| Domena firmowa i token weryfikacji DNS | `organization_domains` | token jest publiczny (trafia do DNS) - to nie sekret |
| Zgody: typ dokumentu, **wersja**, znacznik czasu, użytkownik | `legal_acceptances` | dowód zgody; wersja musi wskazywać realny tekst |
| Dane pracowników: e-mail, imię, nazwisko, dział, rola, status | `users`, `departments` | rola: podmiot przetwarzający |
| Postępy w kursach (w tym moment rozpoczęcia i ukończenia kursu - czas sprawy na ekranie zamknięcia, D-089), wyniki, osiągnięcia (D-111), przypięte osiągnięcia (D-112), awatary, ranking | `course_assignments`, `user_badges`, `users.pinnedAchievements`, leaderboard | ranking widoczny dla organizacji - **uwzględnić w informacji dla pracowników**. Od D-346 (decyzja właściciela 2026-12-15, zastępuje minimalizację z D-112) ranking pokazuje wszystkim pracownikom tej samej organizacji: miejsce, awatar/inicjały, imię i **pełne nazwisko**, nazwę działu (tylko działy od 5 aktywnych osób), poziom, XP łącznie oraz **z bieżącego miesiąca i tygodnia** (czyli także to, kto się w tym czasie uczył), liczbę ukończonych modułów z całego katalogu (bez nazw kursów, terminów i liczby przypisań - ta zdradzałaby kliknięcie w symulację, D-247; z przyrostu XP o 150 zamiast 100 da się jednak wywnioskować wynik 100%) oraz do 3 osiągnięć, które pracownik SAM przypiął (dobrowolnie); pierwsza dwudziestka + własna pozycja, filtr działu. Bez e-maila i danych o symulacjach phishingowych. Organizacja poniżej 5 aktywnych osób nie ma rankingu. Ranking jest domyślnie włączony, więc zmiana obejmuje od razu wszystkie istniejące organizacje - **przed wdrożeniem klientów informuje właściciel** (decyzja 2026-12-15). **Do sprawdzenia z prawnikiem:** podstawa prawna pokazywania współpracownikom nazwiska z wynikiem aktywności szkoleniowej i treść informacji, którą klient przekazuje pracownikom przed włączeniem rankingu. Admin organizacji może ranking wyłączyć (`organizations.leaderboardEnabled`) |
| **Własne zdjęcie profilowe (wizerunek)**: obraz wgrany przez pracownika, przechowywany w bazie jako plik WebP 256×256 | `user_avatar_images` (RLS, D-067) | **wizerunek = dane osobowe**; wgranie zdjęcia jest DOBROWOLNE (alternatywa: gotowy preset albo inicjały). Obraz jest po stronie serwera kodowany od nowa, więc **metadane EXIF, w tym współrzędne GPS, nie są zapisywane**; oryginalny plik nie jest nigdzie przechowywany. Widoczny dla zalogowanych osób z TEJ SAMEJ organizacji (ranking, listy) - obrazek serwuje API po sprawdzeniu organizacji z tokena, nie jest publicznie dostępny pod zgadywalnym adresem. Usuwany natychmiast na żądanie pracownika („Usuń zdjęcie” w ustawieniach konta), przy wyborze presetu oraz kaskadowo z kontem i organizacją |
| Wyniki symulacji phishingowych: wysłano / kliknięto / wysłano formularz (znaczniki czasu per odbiorca), dział jako snapshot, hash tokenu z linku; **wartości wpisane w formularzu strony lądowania NIE są zapisywane ani logowane**; brak pikseli otwarcia | `phishing_campaign_recipients` (moduł kampanii; wyniki per osoba domyślnie niewidoczne - patrz commit 5) | **wymaga osobnej oceny** (monitorowanie pracowników, kodeks pracy, konsultacje ze związkami, DPIA). Adres IP odwiedzającego stronę lądowania nie jest zapisywany w wynikach (tylko krótkotrwały licznik limitu żądań w pamięci) |
| Kopia e-maila autora kampanii (`phishing_campaigns.createdByEmail`) i aktora zmian szablonów | `phishing_campaigns`, `phishing_template_edits` | przeżywa usunięcie konta (dowód rozliczalności) - okres przechowywania |
| **Zgłoszenia podejrzanych wiadomości** (pracownik zgłasza e-mail): nadawca, jego domena i temat (tekst wpisany przez pracownika), **wklejona treść, nagłówki i komentarz** (tylko zgłoszenia prawdziwe), zgłaszający i jego dział (snapshot), status, dopasowanie do symulacji; dla symulacji dodatkowo znacznik `reportedAt` odbiorcy kampanii | `threat_reports` (RLS), `phishing_campaign_recipients.reportedAt` | **treść może zawierać dane osobowe osób trzecich** (nadawca, dane w treści maila, czasem dane pracownika) - pracownika trzeba poinformować, że zgłoszenie widzą osoby odpowiedzialne za bezpieczeństwo w firmie; linki śledzące `/t/<token>` są maskowane przy zapisie; **zgłoszenie dopasowane do symulacji NIE zapisuje treści, nagłówków ani komentarza** (CHECK w bazie) - zostaje temat, nadawca i powiązanie z odbiorcą kampanii |
| **Import pracowników z CSV (podgląd)**: adres e-mail, imię, nazwisko i nazwa działu każdego wiersza pliku, wynik walidacji (powód błędu), nazwa pliku, autor partii (kopia e-maila) | `user_import_batches`, `user_import_rows` (RLS) | dane pracowników wgrane przez administratora klienta (rola: podmiot przetwarzający); **przechowywane maksymalnie ok. 25 h** (podgląd ważny 24 h, job `user-import-retention` co godzinę kasuje partię z wierszami), jedna aktywna partia na organizację; anulowanie kasuje od razu; kopia e-maila autora przeżywa usunięcie jego konta (do usunięcia organizacji); adresów z innych organizacji celowo nie sprawdzamy (brak enumeracji kont) |
| **Import pracowników z CSV (potwierdzony: postęp i raport)**: te same dane wiersza co w podglądzie oraz wynik utworzenia konta, status i powód wysyłki zaproszenia, znaczniki czasu, kopia e-maila potwierdzającego (`confirmedByEmail`) | `user_import_batches`, `user_import_rows` (RLS) | potrzebne administratorowi klienta do śledzenia kolejki zaproszeń (rozłożonej na kolejne doby przez limit antyspamowy) i pobrania raportu CSV; **kasowane 30 dni po zakończeniu importu**, a przy zawieszeniu w przetwarzaniu najpóźniej 60 dni po potwierdzeniu (job `user-import-retention`); anulowanie podglądu kasuje od razu; kopia e-maila potwierdzającego przeżywa usunięcie jego konta (do usunięcia organizacji) |
| **Powiadomienia „ktoś próbował dodać Cię do organizacji”** (adres, który ma już konto w innej organizacji): wiadomość e-mail do właściciela adresu z nazwą organizacji próbującej; dziennik `invite_notices` bez adresu i danych osobowych (tylko organizacja i czas) | `invite_notices` (RLS) | wiadomość informacyjna do osoby, której adres podano bez jej wiedzy (bez linku; anty-enumeracja - administrator nie widzi, czy adres ma konto); dziennik służy wyłącznie do dobowego limitu zaproszeń, wpisy kasowane po 2 dniach (job `invite-expiry`) albo razem z organizacją. **Wygasanie zaproszeń:** konto `INVITED` (dane wskazane przez administratora: e-mail, imię, nazwisko) nieaktywowane przez 30 dni jest usuwane (job `invite-expiry`), a adres nieaktywowanego zaproszenia może przejąć organizacja ze zweryfikowaną domeną adresu albo rejestracja właściciela skrzynki (po kliknięciu linku) |
| **Oczekujące potwierdzenie rejestracji (adres z cudzym nieaktywowanym zaproszeniem)**: e-mail, imię i nazwisko przyszłego administratora, wersja dokumentów prawnych, skrót tokenu | `pending_admin_claims` (RLS) | wpis czeka na kliknięcie linku potwierdzającego skrzynkę rejestrującego (ważność 24 h); usuwany przy kliknięciu, a niewykorzystany kasowany po wygaśnięciu przez job `pending-organization-cleanup` (raz na dobę, więc dane zostają najwyżej ok. 48 h) razem z organizacją-widmem bez admina (dane do faktury: NIP, adres); wpis powstaje tylko, gdy limiter skrzynki (jedna wiadomość na 10 minut) pozwala na wysłanie maila; token nie jest przechowywany jawnie |
| **Ustawienia odtwarzacza i dostępności konta**: lektor (`narrationEnabled`), „Bez limitów czasu” (`noTimeLimits`, D-124; WCAG 2.2.1) i „Język szkoleń” (`contentLocale`, D-133; brak wyboru = język przeglądarki z nagłówka Accept-Language, nagłówek nie jest zapisywany) | `users` (RLS) | ustawienia zmienia wyłącznie sam pracownik (nie administrator); **„Bez limitów czasu” może pośrednio wskazywać na potrzebę dostępności** - nie jest pokazywane administratorowi ani w raportach i rankingu; służy tylko do oceny rozmowy na żywo (serwer nie przyjmuje ciszy po limicie). Usuwane razem z kontem |
| **Wskaźnik ryzyka ludzkiego (D-228-D-230)**: wynik 0-100 organizacji i działów (od 5 osób, bez danych o osobach), dzienna historia wyniku organizacji, a **ranking pojedynczych osób** (wynik, poziom, powody: zaległe szkolenia, kliknięcia / wpisane dane / zgłoszenia w symulacjach z 90 dni) liczony na żądanie, nigdzie nie zapisywany | `risk_score_snapshots` (RLS, tylko liczby organizacji); ranking osób - wyliczany z `course_assignments` i `phishing_campaign_recipients` | **ranking osób to ocena pracownika na podstawie jego zachowania (profilowanie w rozumieniu RODO) - wymaga osobnej oceny w DPIA i informacji dla pracowników.** Dostępny tylko dla ORG_ADMIN i tylko przy włączonych wynikach osobowych (flaga z uzasadnieniem); każdy wgląd zapisuje się w `phishing_result_visibility_audit` (zakres „RISK_PEOPLE”, liczba osób); nie wywołuje żadnych automatycznych skutków (wyłącznie podgląd dla administratora) |
| **Dashboard - podsumowanie organizacji (D-238)**: KPI w okresie 30/90/365 dni z porównaniem do poprzedniego okresu, trendy 12 miesięcy, statystyki modułów, najtrudniejsze pytanie, rekomendacje | wyliczane na żądanie z `course_assignments`, `phishing_campaign_recipients`, `course_versions` (bez zapisu) | wyłącznie agregaty organizacji, bez imion i działów w rekomendacjach. Progi: wskaźniki phishingu od 3 dostarczonych wiadomości w danym oknie (także każdy punkt serii i miesiąc trendu), mediana czasu do zgłoszenia od 3 zgłoszeń, czas modułu od 3 ukończeń, najtrudniejsze pytanie od 5 odpowiedzi wyłącznie z aktywnych (niezarchiwizowanych) przypisań - restarty jednej osoby nie mnożą odpowiedzi (tylko treść pytania - bez klucza odpowiedzi), liczba „kliknęli co najmniej dwa razy” od 3 osób (poniżej - rekomendacja bez liczby). **Bez wyników quizów** (decyzja właściciela 2026-12-01 „Bez wyników w modułach” - ryzyko różnicowe: administrator widzi imiennie, kto ukończył kurs, więc z porównania średniej przed i po czyimś ukończeniu wyliczyłby wynik tej osoby): moduły nie mają średniego wyniku, najtrudniejsze pytanie nie podaje liczby odpowiedzi, a % poprawnych jest zaokrąglony do pełnych 10 |
| **Dashboard - grupy ryzyka, kalendarz symulacji, zgłoszenia od zespołu (D-239)**: liczba osób w grupach (pierwsze kliknięcie w 90 dniach, powtórne kliknięcie w 6 miesiącach, zaległe szkolenia obowiązkowe, nowi pracownicy z 30 dni od aktywacji konta), dni bieżącego miesiąca z wysyłkami / kliknięciami / planem, najbliższa kampania (nazwa, data, działy z migawek, liczba odbiorców), liczby zgłoszeń z okresu i 4 najnowsze zgłoszenia prawdziwych wiadomości (temat, czas, status); **na żądanie lista osób w grupach** (imię i nazwisko albo e-mail, dział) | wyliczane na żądanie z `users`, `course_assignments`, `phishing_campaign_recipients`, `phishing_campaigns`, `threat_reports` (bez zapisu); wgląd w osoby - wpis w `phishing_result_visibility_audit` | liczby grup to agregaty organizacji: widoczne, gdy 0 albo od 3 osób (1-2 => „mniej niż 3 osoby”); kalendarz pokazuje kliknięcia danego dnia dopiero od 3 wiadomości wysłanych tego dnia (mniej - tylko „wysłana”); **kliknięcia i zgłoszenia z opóźnieniem widoczności do 1 h** (jak wyniki kampanii - administrator nie powiąże zmiany z osobą tuż po jej kliknięciu/zgłoszeniu); karta zgłoszeń bez imion, e-maili i **bez działu zgłaszającego**, zgłoszenia symulacji tylko w liczbie wszystkich (**bez tematu kampanii i czasu**), temat zgłoszenia prawdziwego znika razem z treścią po 90 dniach (retencja), za zgłoszenia nie ma punktów. **Lista osób w grupie to wskazanie pracownika na podstawie jego zachowania (jak ranking osób, D-230) - uwzględnić w DPIA i informacji dla pracowników**: tylko ORG_ADMIN i tylko przy włączonych wynikach osobowych (flaga z uzasadnieniem), każde otwarcie zapisuje się w dzienniku wglądów (zakres „RISK_GROUPS”, liczba pokazanych pozycji); najwyżej 50 osób na grupę; brak automatycznych skutków (reakcje automatyczne grup - etap C, wymagają osobnej oceny) |
| **Dashboard - liga działów, zgodność i audyt, pakiet dowodów szkoleń (D-240)**: punkty działów na osobę z bieżącego kwartału (100 za każde ukończone szkolenie, bez wyników), liczba osiągnięć i easter eggów organizacji (bez osiągnięć za wynik), % osób z ukończonymi wymaganymi szkoleniami; **pakiet dowodów** (`/dashboard/evidence`, do druku/PDF): **lista osób z imieniem i nazwiskiem (e-mail tylko zamiast nich), działem, kursem i datą ukończenia** z wybranego okresu (do 5000 wierszy), agregaty kampanii (dostarczone, % kliknięć / wpisanych danych / zgłoszeń), ścieżki (liczba zapisanych i ważnych certyfikatów) | wyliczane na żądanie z `users`, `departments`, `course_assignments`, `user_badges` (+ katalog `badges`), `phishing_campaigns`, `phishing_campaign_recipients`, `learning_paths`, `learning_path_enrollments`, `certificates` (bez zapisu) | liga: działy od 5 aktywnych osób, bez imion; ranking wyłączony, gdy organizacja wyłączyła ranking pracowników (`leaderboardEnabled`). **Punkty i kafelki ligi nie zależą od wyników** (decyzja właściciela po security review: bez premii za wynik 100%, bez punktów osiągnięć, kafelki bez osiągnięć przyznawanych za wynik - inaczej zmiana średniej działu po czyimś ukończeniu zdradzałaby wynik tej osoby, ryzyko różnicowe jak w D-238). **Pakiet dowodów zawiera dane osobowe** (te same, które administrator widzi w statusie pracowników) **także osób z kontami nieaktywnymi (zaproszonymi) i ukończenia z przypisań zarchiwizowanych po powtórce** - to dowód historyczny szkoleń - tylko ORG_ADMIN, `Cache-Control: no-store`, limit 10 pobrań na minutę; administrator drukuje/zapisuje go poza platformą, więc **plik PDF wychodzi poza naszą retencję** - uwzględnić w informacji dla klienta (administrator odpowiada za przechowywanie wydruku). **Bez wyników quizów** (D-238); kampanie tylko jako agregaty od 3 dostarczonych, z opóźnieniem widoczności do 1 h |
| **Oznaczenie kierownictwa i ścieżka NIS2 dla zarządu (D-241)**: flaga „kierownictwo / organ zarządzający” przy koncie pracownika (dane o roli w organizacji, nie kategoria szczególna) i oznaczenie jednej ścieżki szkoleń jako NIS2 dla zarządu; na dashboardzie liczba osób z kierownictwa bez ukończonej ścieżki (grupa ryzyka) i linia „Kierownictwo: X z Y” w karcie zgodności; **w pakiecie dowodów imienna lista kierownictwa** (imię i nazwisko albo e-mail, dział, numer ważnego certyfikatu ścieżki, data ukończenia albo „brak ukończenia”); **lista osób z kierownictwa bez ścieżki** w grupach ryzyka | `users.isManagement`, `learning_paths.isBoardPath` (RLS z FORCE, jak całe tabele); reszta wyliczana na żądanie z `learning_path_enrollments`, `course_assignments`, `certificates` (bez zapisu) | flagę ustawia wyłącznie ORG_ADMIN tej organizacji (nigdy dla konta operatora platformy); podstawa: obowiązek szkolenia członków organów zarządzających (art. 20 ust. 2 NIS2) - uwzględnić w informacji dla pracowników (osoba z kierownictwa wie, że jej ukończenie ścieżki jest pokazywane w dowodach szkoleń). Dane w pakiecie to te same, które administrator już widzi przy ścieżce („Osoby i certyfikaty”) - pakiet wychodzi poza naszą retencję jak reszta pakietu (D-240). Liczba w grupie ryzyka z progiem 3 (1-2 => „mniej niż 3”), lista osób tylko przy włączonych wynikach osobowych z wpisem w dzienniku wglądów (zakres „RISK_GROUPS”) - **próg i bramka służą tu tylko spójności z resztą karty, nie ochronie**: dane kierownictwa są jawne z założenia (NIS2) - „X z Y” w karcie i imienna lista w pakiecie dowodów pokazują je bez progu, a **dziennik wglądów RISK_GROUPS nie obejmuje pakietu dowodów**. Pakiet ma zastrzeżenie, że listę kierownictwa ustala administrator (aktywne konta). **Zmiany flagi i ścieżki zarządu nie są dziś zapisywane w dzienniku zmian** (brak ogólnego dziennika ustawień - B-199). |
| **Reakcje automatyczne grup ryzyka (D-244)**: ustawienia organizacji (która reakcja włączona, wybrany kurs/ścieżka, e-mail administratora, który ostatnio zmienił); dziennik wykonanych reakcji (osoba, grupa, klucz zdarzenia - identyfikator kampanii, ścieżki albo przypisania z terminem; bez treści); **automatyczne przypisanie kursu po kliknięciu w symulację** (pierwsze / powtórne), ścieżki dla nowych pracowników i cotygodniowe przypomnienie o zaległym szkoleniu (najwyżej 4 na przypisanie, zbiorczo w jednym mailu na osobę najwyżej raz na 7 dni; reakcje tylko w dni robocze 8-18 strefy organizacji - D-248); **ponowne przypisanie kursu po kolejnym kliknięciu, gdy poprzedni ukończono przed kliknięciem** (stare przypisanie archiwizowane z historią, D-248); mail do administratorów z samą liczbą osób (raz dziennie zbiorczo); **dziennik zmian ustawień** (`organization_settings_audit`: kto - id i kopia e-maila, kiedy, stara i nowa wartość ustawienia) | `risk_group_reaction_settings`, `risk_group_reaction_runs`, `organization_settings_audit` (RLS z FORCE; dziennik zmian tylko dopisywanie) | **zautomatyzowane działanie na podstawie zachowania pracownika (kliknięcie w symulację)** - skutek to wyłącznie szkolenie, bez skutków prawnych ani oceny (art. 22 RODO nie dotyczy, ale opisać w informacji dla pracowników); domyślnie wyłączone, włącza ORG_ADMIN; mail do pracownika nie wspomina o symulacji; **reakcje na kliknięcia działają wyłącznie przy włączonych imiennych wynikach symulacji** (decyzja właściciela 2026-12-02 - przypisanie kursu z reakcji widać w liście przypisań, więc nie może omijać bramki wyników osobowych), mail do adminów tylko przy włączonych wynikach i z liczbą po progu 3 (1-2 osoby => „mniej niż 3 osoby”); retencja: zajęcia reakcji na kliknięcia (z identyfikatorem kampanii, także znaczniki `admin-mail-pending:<kampania>` czekające na dzienny mail adminów - usuwane przy jego wysyłce) - 180 dni (okno historii kliknięć, usuwane przez job), pozostałe zajęcia (także znaczniki `digest:<dzień>` zbiorczego maila osoby) - do usunięcia konta (kaskada), dziennik zmian do usunięcia organizacji (`actorUserId` zerowany przy usunięciu konta, kopia e-maila zostaje) |
| Przypisanie kursu uzupełniającego po kliknięciu w symulację; **źródło każdego przypisania kursu** (samodzielnie, administrator, ścieżka, reakcja automatyczna, kurs po kliknięciu - D-247) | `course_assignments` (`source`) | pracownik dostaje kurs szkoleniowy; uwzględnić w informacji dla pracowników; **tylko przy włączonych imiennych wynikach symulacji** (D-245, B-201) - lista przypisań kursu wskazuje klikających, więc nie może omijać bramki wyników osobowych; **źródła z kliknięć widoczne w liście tylko przy włączonych wynikach imiennych**, przy wyłączonych scalone ze źródłem „nowi pracownicy” w „Automatycznie” (D-247); retencja źródła jak przypisania (do usunięcia konta/organizacji); przypisania sprzed zmiany bez źródła („Brak danych”) |
| **Certyfikat ukończenia ścieżki szkoleń (D-234, D-236)**: imię i nazwisko z chwili wystawienia, nazwa ścieżki, lista kursów z czasami, łączny czas, data ukończenia, nazwa organizacji, numer i kod weryfikacji (bez wyniku), data utraty ważności | `certificates` (RLS; odczyt po kodzie - wąski wyjątek 9 w CLAUDE.md) | **publiczna strona `/certyfikat/<kod>` pokazuje PEŁNE imię i nazwisko każdemu, kto zna adres z wydruku (decyzja właściciela 2026-11-30) - opisać w informacji dla pracowników i w DPIA**; strona pokazuje też, że certyfikat stracił ważność (ścieżka rozszerzona); kod 128-bitowy, strona bez indeksowania (`noindex`) i bez cache; certyfikat usuwany razem z kontem pracownika albo organizacją (kaskada); retencja po zakończeniu umowy - razem z danymi organizacji. Wystawiany dopiero, gdy pracownik albo administrator pobierze PDF |
| **Zapis ścieżki szkoleń osoby (D-236)**: kto dostał którą ścieżkę, nazwa i lista kursów z chwili przypisania | `learning_path_enrollments` (RLS) | widzi pracownik (swoje) i administrator organizacji (lista osób ścieżki z e-mailem i postępem); usuwany z kontem albo organizacją (kaskada); usunięcie ścieżki go nie kasuje (podstawa wydanych certyfikatów) |
| **Przypisania kursów przez administratora i przypomnienia o terminach (D-232, D-233)**: kurs, termin, obowiązek; mail do pracownika (imię, nazwa kursu, czas trwania, termin, link) 2-7 dni przed terminem, dzień przed i dzień po terminie (dni kalendarzowe, w godzinach 8-18 strefy organizacji); dziennik wysłanych przypomnień (przypisanie, rodzaj, termin - bez treści i adresu); e-mail administratora, który ostatnio zmienił przełącznik (`changedByEmail`) | `course_assignments`, `assignment_reminders`, `training_reminder_settings` (RLS) | cel: realizacja szkoleń zleconych przez pracodawcę; organizacja może wyłączyć przypomnienia w ustawieniach; `changedByEmail` żyje do kolejnej zmiany albo usunięcia organizacji; dziennik przypomnień usuwany razem z przypisaniem (kaskada) - **retencja dziennika do ustalenia** (dziś bez osobnego sprzątania); mail idzie przez MailerSend (odbiorca danych, pkt 4); uwzględnić w informacji dla pracowników |
| Tokeny (reset hasła, weryfikacja e-mail) - tylko hashe | `password_reset_tokens`, `email_verification_tokens` | krótki okres życia |
| Hasła - tylko hashe bcrypt | `users.passwordHash` | brak haseł w logach |
| Dane techniczne: adres IP, logi żądań, ciasteczka sesyjne (`access_token`, `refresh_token`, httpOnly) | API, BFF (`apps/web`) | ciasteczka niezbędne - informacja, bez banera zgody; ocenić, czy dodajemy analitykę |
| Treść wiadomości wysyłanych przez MailerSend | `apps/api/src/email` | odbiorca danych (patrz pkt 4) |
| **Generator szablonu phishingu ze zrzutu maila (D-284)**: zrzut ekranu prawdziwego maila wgrany przez ORG_ADMIN - może zawierać dane osób trzecich (nadawca, adresat, podpis, numery); przed wysłaniem obraz jest przekodowany (bez metadanych EXIF); szkic szablonu zwracany adminowi; dziennik wywołań do limitu (organizacja, id wywołującego, czas) | obraz i szkic tylko w pamięci żądania (nie zapisywane, nie logowane); `phishing_template_generations` (RLS, bez treści); zapisany szablon - `phishing_templates` jak dotąd | **obraz trafia do Anthropic (Claude API, przetwarzanie w USA) - odbiorca danych i transfer poza EOG (pkt 4); uwzględnić w DPIA i umowie powierzenia z klientem (klient jest administratorem danych ze zrzutu)**. Ograniczenie: ostrzeżenie w UI „zamaż dane osobowe przed wgraniem”, instrukcja dla modelu zastąpienia prawdziwych danych fikcyjnymi, wycięcie adresów stron, e-maili i numerów kont ze szkicu po stronie serwera; dziennik wywołań nie zawiera treści - wpisy starsze niż 24 h nic nie liczą, usuwane razem z organizacją (**sprzątanie starszych wpisów do ustalenia**, B-217) |
| **Dodatek „Zgłoś phishing” w Outlooku (D-285)**: połączenie dodatku (hash tokenu, osoba, data wydania, ostatniego użycia, wygaśnięcia i odwołania); zgłoszenia z dodatku - te same dane co zgłoszenia z formularza (wiersz wyżej), z oznaczeniem źródła | `report_addin_tokens` (RLS); `threat_reports.source` | dodatek **sam odczytuje** nadawcę, temat, treść i nagłówki otwartej wiadomości - wysyła je dopiero po podglądzie i potwierdzeniu pracownika (decyzja właściciela 2026-12-08); treść podlega tym samym zasadom co zgłoszenia z formularza (symulacja - bez treści, prawdziwe - retencja 90 dni). Token: 90 dni, w bazie tylko SHA-256, odwoływalny; wygasłe i odwołane tokeny osoby są usuwane przy wydaniu nowego, wszystkie - razem z kontem i organizacją. Okienko dodatku ładuje bibliotekę Office.js z serwerów Microsoft (adres IP pracownika trafia do Microsoft - jak przy każdym dodatku M365, w ramach umowy klienta z Microsoft). Surowy token jest zapisany w pamięci przeglądarki okienka dodatku na urządzeniu pracownika (localStorage); „Rozłącz” w dodatku i odłączenie w „Ustawieniach konta” go unieważniają |
| **Logowanie kontem Microsoft (Entra ID, D-322)**: identyfikator dzierżawy Microsoft organizacji (`tid`), przełącznik „Wymagaj SSO”; przy koncie - stały identyfikator osoby w dzierżawie (`oid`) | `organization_sso_connections` (RLS); `users.entraObjectId` | dzierżawę podłącza ORG_ADMIN klienta; `oid` zapisywany przy pierwszym logowaniu kontem Microsoft, usuwany razem z kontem i organizacją, a także przy odłączeniu dzierżawy (D-322). Tokenów Microsoft nie przechowujemy. Przy logowaniu przeglądarka pracownika łączy się z Microsoft (login.microsoftonline.com) - w ramach umowy klienta z Microsoft; Microsoft przekazuje nam e-mail, `oid` i `tid` (bez dostępu do skrzynki ani katalogu). Uwzględnić w polityce prywatności (źródło danych: dostawca tożsamości klienta) |
| **„Sprawdź maila” w dodatku Outlooka (D-288)**: (1) ocena regułami - w okienku na urządzeniu pracownika, nic nie jest wysyłane; (2) ocena AI na żądanie („Oceń dokładniej”) - nadawca, temat, treść tekstowa, linki (pełne adresy z parametrami - mogą zawierać jednorazowe tokeny, np. link resetu hasła) i nagłówki nadawcy/uwierzytelnienia otwartej wiadomości (bez adresatów i tras - wybierane już w okienku); dziennik wywołań do limitu (organizacja, osoba, czas); znacznik „zgłoszone po sprawdzeniu” przy zgłoszeniu i wyniku symulacji | treść i wynik oceny tylko w pamięci żądania (nie zapisywane, nie logowane); `mail_analysis_requests` (RLS, bez treści; wpisy starsze niż doba usuwane przy kolejnym wywołaniu w organizacji, wszystkie - z kontem i organizacją); `threat_reports.afterAnalysis`, `phishing_campaign_recipients.reportedAfterAnalysis` | **ocena AI: treść maila (także dane osób trzecich - nadawcy, podpisy) trafia do Anthropic (Claude API, USA) - odbiorca danych i transfer poza EOG (pkt 4); włącza ją ORG_ADMIN klienta (domyślnie wyłączona, zmiana w dzienniku ustawień) - uwzględnić w DPIA i umowie powierzenia; pracownik sam klika „Oceń dokładniej” dla konkretnej wiadomości.** Wynik „po sprawdzeniu” jest wynikiem osobowym symulacji (te same zasady widoczności co „zgłosił”) |

## 3. Cele i podstawy prawne (art. 6 RODO)

- [ ] Założenie i obsługa konta organizacji, świadczenie usługi - wykonanie umowy (6.1.b).
- [ ] Fakturowanie, księgowość - obowiązek prawny (6.1.c).
- [ ] Bezpieczeństwo (limity żądań, logi, weryfikacja domeny, ochrona przed nadużyciami) - prawnie uzasadniony interes (6.1.f).
- [ ] Zgody na regulamin i zapoznanie z polityką - to **potwierdzenia**, nie zgoda w rozumieniu art. 6.1.a; ustalić
  wprost, na czym opieramy przetwarzanie, żeby nie wprowadzać w błąd.
- [ ] Marketing/„Umów demo” (`demo_requests`) - osobny cel i podstawa; sprawdzić, jakie dane zbiera formularz
  i jak długo je trzymamy.

## 4. Odbiorcy i transfery

- [ ] Hosting (AWS eu-central-1 planowany, obecnie VPS) - dostawca infrastruktury, umowa powierzenia, lokalizacja UE.
- [ ] **MailerSend** (wysyłka e-maili transakcyjnych i kampanii) - podmiot przetwarzający; sprawdzić lokalizację
  przetwarzania i transfer poza EOG (SCC).
- [ ] **Cloudflare** (Tunnel, TLS, ruch przechodzi przez ich sieć) - podmiot przetwarzający, transfer poza EOG.
- [ ] **Anthropic** (Claude API - generator szablonu phishingu ze zrzutu maila, D-284; ocena maila w dodatku Outlooka, gdy organizacja
  ją włączy, D-288) - podmiot przetwarzający (dalszy
  podmiot przetwarzający wobec klienta); przetwarzanie w USA: DPA z Anthropic zawarta (informacja właściciela 2026-12-09, D-289) -
  potwierdzić w niej SCC, sprawdzić okres retencji
  danych żądań po stronie dostawcy i brak trenowania na danych API; dopisać do listy podprocesorów dla klientów. Funkcja
  działa tylko, gdy na serwerze ustawiono `ANTHROPIC_API_KEY`. Alternatywa z przetwarzaniem w UE (np. Amazon Bedrock we
  Frankfurcie) odłożona - decyzja właściciela 2026-12-07.
- [ ] **GitHub/GHCR** - tylko obrazy i kod; potwierdzić, że nie trafiają tam dane osobowe.
- [ ] **Stripe** (planowane: fakturowanie z danych firmy) - osobny administrator/podmiot przetwarzający, dopisać
  przy uruchomieniu płatności.
- [ ] SSO Microsoft (planowane) - dopisać przy wdrożeniu.

## 5. Okresy przechowywania

- [ ] **Organizacje bez zweryfikowanej domeny: usuwane po 14 dniach od rejestracji** (ostrzeżenie mailem po 7 dniach;
  job `pending-organization-cleanup`, kaskadowo z użytkownikami, danymi do faktury i zgodami) - wpisać wprost.
- [ ] Konta aktywne: przez czas umowy + okres wygaśnięcia; co po wypowiedzeniu (eksport, usunięcie, termin).
- [ ] Dane do faktury/księgowe - zgodnie z przepisami (zwykle 5 lat od końca roku podatkowego).
- [ ] Logi i backupy - okres i mechanizm usuwania; jak backupy mają się do żądania usunięcia.
  **Kopie bazy (B-117, D-136, `docs/ops/BACKUP.md`):** codzienny zrzut całej bazy (wszystkie dane osobowe), szyfrowany (age) kluczem
  spoza serwera, którego nie ma też Cloudflare (przechowuje wyłącznie szyfrogram), w prywatnym buckecie Cloudflare R2 z jurysdykcją UE;
  **retencja 14 dni** (reguła cyklu życia + blokada obiektów bucketu). Cloudflare dopisać do rejestru podprzetwarzających i DPA z klientami. Dane usunięte w aplikacji
  (konto, organizacja) znikają z kopii najpóźniej po 14 dniach - kopii nie edytujemy pojedynczo; przy odtworzeniu z kopii ponownie
  usuwamy dane, których usunięcia zażądano po jej wykonaniu. Wpisać do polityki: cel (ciągłość działania), okres, lokalizacja, podmiot
  przetwarzający (Cloudflare).
- [ ] Zgody (`legal_acceptances`) - jak długo jako dowód, mimo usunięcia konta.
- [ ] **Własne zdjęcie profilowe** (`user_avatar_images`, D-067): trzymane tak długo, jak pracownik je ma ustawione -
  usuwane natychmiast na jego żądanie, przy zmianie na preset oraz kaskadowo z kontem i organizacją. Brak osobnego
  okresu retencji; wpisać do polityki jako dane podawane dobrowolnie (alternatywa: preset albo inicjały).
- [ ] **Zgłoszenia podejrzanych wiadomości** (`threat_reports`) - decyzja właściciela produktu (2026-09-20), dwa przypadki:
  (1) zgłoszenie **dopasowane do symulacji**: treść, nagłówki i komentarz **nie są zapisywane w ogóle** (usuwane w chwili
  dopasowania, egzekwuje to CHECK w bazie); zostają temat, nadawca i powiązanie z odbiorcą kampanii - do usunięcia organizacji
  (statystyki wyników); (2) zgłoszenie **prawdziwe**: treść, nagłówki, komentarz, **a także nadawca i temat usuwane po 90 dniach** (job
  `threat-report-retention`, codziennie 03:30 UTC; zostaje wyłącznie **domena nadawcy** - statystyki „najczęstsze domeny” - oraz
  status, daty, zgłaszający i dział; decyzja właściciela produktu 2026-09-20, bo pracownik może wpisać dane osobowe także w
  polach nadawcy i tematu); po usunięciu konta zgłaszającego `reporterUserId` jest zerowany. Wpisać oba okresy w polityce prywatności.
- [ ] **Dziennik zmian ustawień organizacji** (`organization_settings_audit`, D-244, D-246/B-199): kto (id i kopia e-maila administratora),
  kiedy i co zmienił - reakcje automatyczne grup ryzyka, oznaczenie kierownictwa osoby, ścieżka NIS2 dla zarządu, samodzielne dołączanie,
  ranking, przypomnienia, strefa czasowa, trudność symulacji działów. **Retencja: do usunięcia organizacji** (decyzja właściciela
  2026-12-02) - kopia e-maila administratora przeżywa usunięcie jego konta (`actorUserId` zerowany); rola aplikacji nie może wpisów
  zmieniać ani usuwać. Wpis o kierownictwie wskazuje osobę **wyłącznie identyfikatorem** (bez kopii imienia, nazwiska, e-maila); „Historia
  zmian” w Ustawieniach (tylko ORG_ADMIN) pokazuje bieżące imię i nazwisko (konto bez imienia i nazwiska - jego e-mail), a po usunięciu
  konta - „usunięte konto” (sam identyfikator zostaje w dzienniku do usunięcia organizacji). Nazwy ścieżek i działów zapisujemy we wpisie
  (struktura firmy, nie dane osobowe). W polityce prywatności: kategoria „dziennik zmian ustawień” (dane administratorów, cel:
  rozliczalność zmian, które wpływają na kartę zgodności i pakiet dowodów), okres - do usunięcia organizacji.
- [ ] **Dziennik wykonanych reakcji** (`risk_group_reaction_runs`, D-244): wpisy reakcji na kliknięcia (klucz = identyfikator kampanii)
  **usuwane po 180 dniach** (job `risk-group-reactions`, okno historii kliknięć), pozostałe (ścieżka, przypisanie z terminem) - do
  usunięcia konta osoby albo organizacji. Zdecydować okres retencji razem z pozostałymi audytami (niżej).
- [ ] **Audyty modułu symulacji phishingowych** (`phishing_template_edits`, później `phishing_result_visibility_audit`):
  zawierają **kopię adresu e-mail aktora** (kto zmienił szablon / włączył widok osobowy), która **przeżywa usunięcie
  konta pracownika** (`actorUserId` jest zerowany, e-mail zostaje) - do czasu usunięcia organizacji. Zdecydować:
  podstawę (rozliczalność / uzasadniony interes), okres retencji i czy maskować e-mail po usunięciu konta; opisać w
  polityce i w DPIA modułu (patrz sekcja 8).

## 6. Prawa osób i ich realizacja

- [ ] Dostęp, sprostowanie, usunięcie, ograniczenie, przenoszenie, sprzeciw; skarga do PUODO.
- [ ] **Proces techniczny:** kto (administrator klienta czy my) realizuje żądanie pracownika; jak wyeksportować/usunąć
  dane użytkownika i organizacji (dziś usuwanie organizacji jest kaskadowe, brak self-service dla pojedynczej osoby).
- [ ] Czas odpowiedzi (1 miesiąc) i kanał kontaktu.

## 7. Bezpieczeństwo (spójne ze stroną `/bezpieczenstwo`)

- [ ] Izolacja danych klientów: filtr po `organizationId` w każdym zapytaniu + Row-Level Security w bazie (FORCE).
- [ ] Hasła hashowane (bcrypt), tokeny jednorazowe w postaci hashy, sesje w ciasteczkach httpOnly, ochrona CSRF (Origin).
- [ ] Weryfikacja własności domeny rekordem DNS przed odblokowaniem organizacji.
- [ ] Ochrona przed enumeracją kont (identyczne odpowiedzi rejestracji), limity żądań.
- [ ] Polityka zgłaszania incydentów: termin 72 h dla organu, informowanie klientów (jako podmiot przetwarzający -
  bez zbędnej zwłoki), kontakt do zgłoszeń podatności.
- [ ] Nie obiecywać w treści niczego, czego kod nie robi (np. SSO, szyfrowanie na poziomie pól, certyfikaty ISO).

## 8. Szczególne ryzyka tego produktu

- [ ] **Symulacje phishingowe** wobec pracowników: podstawa i zakres monitorowania, informowanie pracowników,
  zakaz wykorzystywania wyników do sankcji (jeśli tak zdecydujemy), DPIA - **przed** uruchomieniem modułu kampanii.
- [ ] **DPIA - wyniki osobowe symulacji (kto kliknął)**: to monitorowanie zachowania pracowników (kodeks pracy, konsultacje ze
  związkami/przedstawicielami, cel i proporcjonalność, informacja dla pracowników, zakaz wykorzystania do sankcji - decyzja
  klienta). Środki w produkcie: (1) domyślnie WYŁĄCZONE - wyniki tylko zagregowane per dział, próg minimalnej liczebności 3 osób z
  łączeniem małych grup (brak identyfikacji w działach 1-2 osobowych); (2) włączenie wyłącznie przez administratora organizacji z
  pisemnym uzasadnieniem (min. 20 znaków, CHECK w bazie); (3) dziennik dostępu append-only: włączenie/wyłączenie, każdy wgląd i
  eksport (kto, kiedy, którą kampanię, jaki zakres, ile osób), kopia e-maila aktora przeżywa usunięcie konta; (4) kierownik
  działu widzi wyłącznie agregaty własnego działu (bez metadanych pozostałych kampanii organizacji), nigdy danych osobowych;
  **ryzyko rezydualne ZAAKCEPTOWANE decyzją właściciela produktu (2026-09-20), do wpisania w DPIA:** administrator, który sam
  dobiera odbiorców kampanii, może przez porównanie wyników kampanii różniących się o małą grupę wyliczyć wynik grupy poniżej
  progu (patrz `docs/phishing-simulations.md`, "Znane, nieusunięte ograniczenie") - dotyczy roli, która i tak ma audytowaną
  ścieżkę do danych osobowych; próg 3 bez zmian; w backlogu alert audytowy, gdy kampanie w 7 dni różnią się o mniej niż 3 osoby; (5) wyniki per osoba nie są kopiowane do eksportu dashboardu; (6) wartości
  wpisane w formularzu strony lądowania nie są zapisywane ani logowane. Do rozstrzygnięcia: okres przechowywania wyników i dziennika
  (dziś: do usunięcia organizacji), rola podmiotu przetwarzającego.
- [ ] **Skrzynka zgłoszeń, notatki i powiadomienia** (commit 3/5): (1) zgłaszający jest widoczny dla `ORG_ADMIN` wyłącznie w szczegółach zgłoszenia (potrzebne do odpowiedzi
  pracownikowi; każdy wgląd audytowany), nie na liście; kierownik działu widzi listę własnego działu wyłącznie jako **datę, status, samą DOMENĘ nadawcy i informację, czy zgłoszenie było
  powiązane z symulacją** - **bez tematu i pełnego nadawcy** (dane osób trzecich; decyzja właściciela produktu 2026-09-20: kierownik nie
  obsługuje zgłoszeń), bez zgłaszającego, treści i notatek; z opóźnieniem godziny i tylko dla działów z >= 3 innymi osobami niż on sam
  (mniej: bez listy); pełny adres nadawcy i temat widzi wyłącznie `ORG_ADMIN`;
  (2) dziennik zdarzeń zgłoszenia (`threat_report_events`) zawiera **kopię e-maila admina** (autor zmiany statusu/notatki), która
  przeżywa usunięcie jego konta - do czasu usunięcia organizacji (jak audyty modułu, patrz sekcja 5); **treść notatek jest czyszczona po
  90 dniach** razem z treścią zgłoszenia; (3) powiadomienia mailowe do adminów (zbiorczo, max 1 / 15 min) **nie zawierają treści zgłoszeń ani
  danych zgłaszających**, tylko liczbę i link - mail idzie przez dostawcę poczty transakcyjnej (MailerSend); (4) **każdy wgląd ORG_ADMIN w szczegóły zgłoszenia jest
  audytowany** (`threat_report_views`: kto, kiedy, które zgłoszenie - jak wgląd w wyniki osobowe; kopia e-maila admina przeżywa usunięcie
  konta do czasu usunięcia organizacji, patrz sekcja 5); (5) agregaty wyników są odświeżane co godzinę (migawka w Redisie: same liczby per dział, bez
  danych osobowych) - ograniczenie kanału różnicowania w czasie.
- [ ] **Zgłaszanie podejrzanych wiadomości**: cel (bezpieczeństwo organizacji, uzasadniony interes / wykonanie umowy), zakres
  (patrz sekcja 2 i 5), dostęp (skrzynka zgłoszeń: ORG_ADMIN; kierownik działu - ograniczony widok bez tożsamości zgłaszającego
  i bez treści; wprowadzane w kolejnych commitach modułu - zaktualizować ten wpis przy wdrożeniu panelu), zakaz wykorzystywania
  zgłoszeń do oceny pracownika. Zgłoszenie po kliknięciu w symulację (`reportedAt` po `clickedAt`) trafia do statystyk
  zbiorczych (te same grupy i próg 3 co kliknięcia; KPI „zgłaszalność”); wynik osobowy (kto zgłosił, kto po kliknięciu) podlega
  tym samym zasadom co pozostałe wyniki osobowe (flaga, audyt, tylko ORG_ADMIN). Nowy kanał różnicowania w czasie (zgłoszenia
  napływają po kampanii) - opisany w `docs/phishing-simulations.md`, do wpisu w DPIA razem z K1. Dopasowanie do symulacji
  jest heurystyczne (token w treści albo dokładny nadawca i temat) - opisać w informacji dla pracowników, że zgłoszenie
  ćwiczebnej wiadomości nie trafia do skrzynki zgłoszeń.
- [ ] **Odbiorcy kampanii spoza zweryfikowanej domeny organizacji** (np. kontraktorzy na Gmailu): podstawą jest, że
  odbiorca jest kontem `ACTIVE` (sam aktywował konto linkiem z maila = potwierdził członkostwo w organizacji); wysyłka
  z naszej domeny do osób trzecich jest ryzykiem nadużycia - patrz backlog (alert SUPER_ADMIN >20% odbiorców spoza domeny)
  i `docs/phishing-simulations.md`.
- [ ] **Strona lądowania i śledzenie** (`/t/<token>`): token 256-bitowy w bazie tylko jako hash, ważny 90 dni od zajęcia (chwili wysyłki), jawny w logach dostępowych infrastruktury;
  strona bez cookie, bez marek, `noindex`; kliknięcie zalicza JS strony po 2,5 s lub interakcji (nie samo pobranie
  strony); dobowy limit wysyłek 2 x liczba licencji na organizację. Informacja dla pracowników o samym istnieniu symulacji.
- [ ] **Reakcje automatyczne na kliknięcie w symulację (D-244)**: automatyczne przypisanie szkolenia na podstawie zachowania
  pracownika - opisać w informacji dla pracowników i w DPIA wyników symulacji (cel: szkolenie, nie sankcja; włącza organizacja).
  Decyzja właściciela (2026-12-02): przypisanie kursu z reakcji jest widoczne w liście przypisań kursu, dlatego reakcje na kliknięcia działają
  **wyłącznie przy włączonych imiennych wynikach symulacji** (te same środki co wyniki osobowe: flaga z uzasadnieniem, audyt); wyłączenie
  flagi zatrzymuje je od razu. Mail do adminów - tylko przy włączonej fladze, liczba poniżej 3 jako „mniej niż 3 osoby”. Natychmiastowe
  przypisanie kursu uzupełniającego po kliknięciu (`assignFollowUpCourse`) ma tę samą bramkę (D-245). **Źródło przypisania** (D-247,
  `course_assignments.source`): lista osób z kursem pokazuje, kto utworzył przypisanie; źródła z kliknięć („Reakcja: kliknięcie”, „Kurs po
  kliknięciu”) widać wyłącznie przy włączonych wynikach imiennych - przy wyłączonych wszystkie źródła automatyczne (także „nowi
  pracownicy”) są scalone w „Automatycznie”, więc sama etykieta nie wskazuje klikających po wyłączeniu flagi. **Ryzyko szczątkowe (B-206):**
  termin kursu po kliknięciu (chwila kliknięcia + 14 dni) i skład ścieżki „Nowi pracownicy” nadal pozwalają administratorowi wywnioskować
  kliknięcie z okresu włączonej flagi - uwzględnić w DPIA albo usunąć przed startem (B-206).
- [ ] **Ranking i odznaki** (grywalizacja) - widoczność wyników dla współpracowników.
- [ ] Wysyłka e-maili phishingowych z osobnej domeny - reputacja, regulamin dostawcy poczty, zgoda klienta na
  symulacje (pkt regulaminu).
- [ ] Dane dzieci/osób poniżej 16 lat - potwierdzić, że usługa jest tylko B2B dla osób dorosłych.

## 9. Regulamin (poza polityką prywatności)

- [ ] Zawarcie umowy przez rejestrację, kto może się rejestrować (osoba umocowana), skutek niezweryfikowania domeny
  (usunięcie po 14 dniach).
- [ ] Plany, licencje, cennik, fakturowanie, wypowiedzenie, odpowiedzialność, SLA, prawo właściwe, zmiany regulaminu.
- [ ] Zasady dopuszczalnego użycia symulacji phishingowych (tylko wobec własnych pracowników, bez szkodliwych treści).

## 10. Powiązanie z kodem (żeby dokumenty nie rozjechały się z produktem)

- [ ] `LEGAL_DOCUMENT_VERSION` w `packages/shared` zmieniana przy każdej zmianie tekstu; nowa wersja = ponowna
  akceptacja (proces do zaprojektowania).
- [ ] Zmiana zakresu przetwarzania (nowy moduł, nowy odbiorca danych, nowe dane w formularzu) = aktualizacja tej
  listy i polityki **przed** wdrożeniem.
