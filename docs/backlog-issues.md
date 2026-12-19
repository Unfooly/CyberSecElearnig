# Backlog jako zgłoszenia (issues)

Backlog rozproszony po README, `docs/*.md` i uwagach z przeglądów, zebrany w jednym miejscu **w formie gotowej do założenia jako
zgłoszenia w GitHub**. Każdy wpis ma tytuł, etykiety, priorytet, źródło, opis i kryteria akceptacji.

## Jak z tego korzystać

0. **Hurtowo:** `scripts/create-issues.sh` zakłada etykiety (`gh label create --force`) i zgłoszenia (`gh issue create`) ze wszystkich wpisów
   poniżej (wymaga `gh` i zalogowania: `gh auth login` albo `GH_TOKEN`). Jest idempotentny: pomija zgłoszenia, których numer `B-NNN` jest już
   w tytule któregoś zgłoszenia (otwartego lub zamkniętego), oraz wpisy ze statusem „zrobione”; przed zapisem sprawdza etykiety. Najpierw
   `scripts/create-issues.sh --dry-run` (tylko drukuje polecenia), potem bez flagi; `--repo WLASCICIEL/REPO` wskazuje repozytorium.
1. Zakładasz zgłoszenie ręcznie (tytuł = nagłówek wpisu, treść = Opis + Kryteria akceptacji, etykiety jak niżej), a do wpisu tutaj dopisujesz numer
   zgłoszenia w polu `Zgłoszenie:`. Od tej chwili źródłem prawdy jest zgłoszenie; wpis tutaj zostaje jako indeks.
2. Wpis zrobiony przez PR oznaczasz `Status: zrobione (PR #N)` (nie usuwasz - historia).
3. Nowe uwagi odłożone z review dopisujesz tu w tym samym PR (CLAUDE.md, „Praca zespołowa”).
4. Etykiety do założenia w repo: priorytet `P1` (przed publicznym startem), `P2` (wkrótce), `P3` (kiedyś); typ `bug`, `security`, `tech-debt`,
   `feature`, `docs`, `ops`, `decision-needed`; moduł `mod:auth`, `mod:rejestracja`, `mod:kursy`, `mod:dashboard`, `mod:phishing`,
   `mod:zgloszenia`, `mod:import`, `mod:gamifikacja`, `mod:web`, `mod:ci`, `mod:db`; oraz `good first issue` dla małych, dobrze opisanych zadań.
5. Wpisy `decision-needed` nie wolno implementować bez decyzji właściciela produktu (CLAUDE.md); najpierw wpis w `docs/decisions.md`.

Pochodzenie: README (sekcje „Backlog …”), `docs/phishing-simulations.md`, `docs/user-import.md`, `docs/deploy-test.md`, przeglądy
bezpieczeństwa i kodu tej serii prac. Wpisy oznaczone **(zweryfikuj)** pochodzą ze starszych notatek README i mogły się zdezaktualizować.

---

## A. Przed publicznym startem (P1)

### B-001 Finalne dokumenty prawne: regulamin, polityka prywatności, bezpieczeństwo
- Etykiety: `P1`, `feature`, `docs`, `mod:web` · Źródło: README „Strony prawne”, CLAUDE.md „Warunek publicznego startu”, `docs/legal/privacy-policy-checklist.md`
- Opis: `/regulamin`, `/polityka-prywatnosci`, `/bezpieczenstwo` mają placeholdery i `noindex`, zgody zapisują wersję `draft-1`.
- Akceptacja: dokumenty bez placeholderów i bez `noindex`, poprawna `LEGAL_DOCUMENT_VERSION`, linki w stopce, checklista prywatności zamknięta (w tym role stron).

### B-002 Własna, zweryfikowana domena nadawcy w MailerSend
- Etykiety: `P1`, `ops`, `mod:ci` · Źródło: CLAUDE.md „E-mail”, README „Moduł e-mail”
- Opis: dziś domena trial (wysyłka tylko do ograniczonej puli adresów). Kampanie phishingowe mają iść z OSOBNEJ domeny niż maile transakcyjne.
- Akceptacja: dwie zweryfikowane domeny (transakcyjna, symulacje) z SPF/DKIM/DMARC; `GET /phishing/config` pokazuje `configured: true`, poprawny `senderDomain`.

### B-003 Limit na brzegu (WAF/rate limiting) dla `/t/*` i `/api/t/*`
- Etykiety: `P1`, `ops`, `security`, `mod:phishing` · Źródło: `docs/deploy-test.md` „Limit na brzegu - WARUNEK STARTU”
- Opis: limit w API jest w pamięci procesu i nie zastępuje limitu brzegowego.
- Akceptacja: reguła Cloudflare (np. 120 żądań/min na adres, blokada 10 min), `TRUST_PROXY=true`, API bez wystawionych portów, ograniczony dostęp do logów.

### B-004 Ochrona przed masowym zakładaniem organizacji
- Etykiety: `P1`, `security`, `mod:rejestracja` · Źródło: README „Backlog rejestracji firmy”
- Opis: throttle 10/min/IP i limit 50 zadań w tle; brak CAPTCHA (Turnstile/hCaptcha), limitu globalnego i limitu niezweryfikowanych organizacji na domenę.
- Akceptacja: CAPTCHA na `/register`, limit niezweryfikowanych organizacji na domenę, test przeciążenia (503 zamiast pamięci).

### B-005 Helmet i CORS w API
- **Status: zrobione** (Helmet z konfiguracją domyślną, bez CSP: `common/security-headers.ts`, test `security-headers.spec.ts`). Kryterium „CORS zawężony do
  `FRONTEND_URL`” ZMIENIONO na „CORS niewłączony” (najściślejsza konfiguracja: API woła server-side BFF, uwierzytelnianie nagłówkiem, nie cookie); patrz `docs/decisions.md` D-047
- Etykiety: `P1`, `security`, `mod:auth` · Źródło: README „Backlog bezpieczeństwa modułu auth”
- Opis: w `apps/api/src/main.ts` nie było Helmet.
- Akceptacja: nagłówki bezpieczeństwa i test nagłówków (także na odpowiedziach błędów parsera).

### B-006 Ponowna akceptacja dokumentów prawnych po zmianie wersji
- Etykiety: `P1`, `feature`, `decision-needed`, `mod:auth` · Źródło: README „Ponowna akceptacja dokumentów”
- Opis: gdy `LEGAL_DOCUMENT_VERSION` jest nowsza niż zaakceptowana, po logowaniu potrzebny ekran akceptacji i blokada reszty aplikacji.
- Akceptacja: decyzja, kto akceptuje w imieniu organizacji; sprawdzenie wersji w API (guard/pole logowania), endpoint zapisu zgody, ekran w web, testy.

### B-007 Throttler żądań w Redisie (limity per instancja)
- Etykiety: `P1`, `tech-debt`, `mod:auth` · Źródło: README „Backlog rejestracji firmy”
- Opis: `@nestjs/throttler` liczy w pamięci procesu, więc przy więcej niż jednej instancji API limity są per instancja.
- Akceptacja: storage w Redisie z awaryjnym fallbackiem, test dwóch instancji (lub testu współdzielenia), dokumentacja w README.

### B-008 Monitoring pamięci Redisa i alert przy 80%
- Etykiety: `P1`, `ops` · Źródło: README „Backlog operacyjny (Redis)”
- Opis: prod Redis ma `maxmemory 128mb` i `noeviction`; zapełnienie oznacza błędy zapisu (limiter maili fail-open, brak `sessions-revoked:*`, joby bez stanu).
- Akceptacja: zbieranie `used_memory / maxmemory`, alert przy 80%, decyzja o limicie; Redis chroniony hasłem i siecią wewnętrzną.

### B-009 Alert na błędy pracy w tle rejestracji
- Etykiety: `P1`, `ops`, `mod:rejestracja` · Źródło: README „Praca w tle = błędy tylko w logu”
- Opis: awaria zapisu/maila w tle nie dociera do klienta (celowo), widać ją tylko w logu.
- Akceptacja: alert na log „zadanie w tle (rejestracja) nie powiodło się”; runbook.

### B-010 Gałąź `main` chroniona i wymagane joby CI
- Etykiety: `P1`, `ops`, `mod:ci` · Źródło: CLAUDE.md „Praca zespołowa”
- Opis: ustawienia GitHub: wymagany PR, zielone `lint + testy` i `testy e2e (api)`, 1 zatwierdzenie, brak force-push. Wymaga planu Team (dziś Free);
  do czasu upgrade'u działa lokalny hook `.githooks/pre-push` (blokada pushu na `main`, `docs/decisions.md` D-048), którego NIE da się wymusić na
  klonie (każdy włącza go sam), więc to tylko dyscyplina, nie ochrona.
- Sprawdzenia CI biegną już na każdym PR (D-049); po upgrade'ie ustaw je jako WYMAGANE pod stałymi nazwami `lint + testy` i `testy e2e (api)`.
- Akceptacja: upgrade planu, reguły ochrony włączone (w tym wymagane sprawdzenia) i opisane w README; hook zostaje jako pierwsza linia obrony.

## B. Rejestracja, auth, dane

### B-011 Unieważnianie linku aktywacyjnego przez osoby trzecie
- Etykiety: `P2`, `security`, `mod:rejestracja` · Źródło: README „Backlog rejestracji firmy”
- Opis: nowy link kasuje poprzedni nieużyty token, więc obcy może powtarzalnie unieważniać ważny link ofiary (limit 1 mail/skrzynka/10 min + 10/min/IP).
- Akceptacja: nie kasujemy tokenu, który ma jeszcze >1 h ważności (albo równoważne rozwiązanie), test.

### B-012 Kraje poza PL i numer VAT
- Etykiety: `P3`, `feature`, `decision-needed`, `mod:rejestracja` · Źródło: README, CLAUDE.md „Planowane”
- Opis: dziś CHECK `country = 'PL'`, NIP z sumą kontrolną. Inne kraje: zdjęcie CHECK-a, walidacja VAT-ID (VIES), formaty kodu pocztowego, zmiany formularza.
- Akceptacja: decyzja o krajach; migracja, walidacja, formularz, testy.

### B-013 Pełny flow samodzielnego dołączania pracowników (`selfJoinEnabled`)
- Etykiety: `P3`, `feature`, `decision-needed`, `mod:rejestracja` · Źródło: README, CLAUDE.md
- Opis: istnieje tylko przełącznik, którego nic nie czyta. Brakuje ekranu „dołącz”, potwierdzenia skrzynki, roli domyślnej, limitu licencji, akceptacji admina.
- Akceptacja: decyzja produktowa; potem implementacja z testami A/B.

### B-014 Potwierdzenie decyzji: globalna unikalność `users.email` (D-009)
- Etykiety: `P2`, `decision-needed`, `mod:auth` · Źródło: README, `docs/decisions.md` D-009
- Opis: ta sama osoba nie może mieć kont w dwóch organizacjach-klientach pod jednym adresem.
- Akceptacja: decyzja właściciela produktu wpisana do `docs/decisions.md` (Przyjęta albo Zastąpiona).

### B-015 Polityka haseł: sprawdzanie znanych wycieków
- Etykiety: `P3`, `security`, `mod:auth` · Źródło: README „Backlog bezpieczeństwa modułu auth”
- Opis: dziś tylko `@MinLength(8)`; produkt uczy klientów higieny haseł.
- Akceptacja: sprawdzenie w HaveIBeenPwned (range API, k-anonimowość) z fallbackiem przy awarii usługi.

### B-016 `POSTGRES_PASSWORD` zahardkodowane w `docker-compose.yml` i port 5432 na `0.0.0.0`
- Etykiety: `P2`, `security`, `ops` · Źródło: README „Backlog bezpieczeństwa modułu auth”
- Opis: hasło superusera (BYPASSRLS) w pliku; przy wzorcowaniu produkcji na tym pliku unieważnia rozdział ról.
- Akceptacja: hasło ze zmiennej env (jak `APP_DB_PASSWORD`), port tylko na `127.0.0.1`.

### B-017 SSO Microsoft (Entra ID)
- **Status: zrobione w kodzie, do sprawdzenia na żywo** (decyzja D-322, 2026-12-13; PR 1 - schemat, RLS, wyjątek 12; PR 2 - API, D-324;
  PR 3 - panel, D-325). Przed włączeniem u klienta: logowanie na prawdziwej dzierżawie (także konto z domeny federacyjnej - `acct`/`idp`).
- Etykiety: `P3`, `feature`, `mod:auth` · Źródło: CLAUDE.md „Planowane”
- Opis: uzupełnienie potwierdzania domeny i logowania. Zakres wg D-322: tylko Entra ID (OIDC), tylko istniejące konta, dzierżawę podłącza
  ORG_ADMIN, przełącznik „Wymagaj SSO”.
- Akceptacja: decyzja i projekt (D-322); implementacja w trzech PR-ach.

### B-018 Fakturowanie w Stripe z `organization_billing_details`
- Etykiety: `P3`, `feature`, `decision-needed` · Źródło: CLAUDE.md „Planowane”
- Opis: na MVP wystarczy webhook + ręczna zmiana planu przez super-admina.
- Akceptacja: decyzja o zakresie; projekt; implementacja.

### B-019 Aktualizacja README: sekcje nieaktualne wobec kodu **(zweryfikuj)**
- **Status: zrobione** (README opisuje stan faktyczny: rejestracja, nazwa organizacji, normalizacja e-maila, eksport CSV, dev-fallback e-maila, wygasanie kont, lista zadań w tle, szablony maili)
- Etykiety: `P2`, `docs` · Źródło: porównanie README z CLAUDE.md i kodem
- Opis: m.in. „Nazwa organizacji = domena e-maila, unikalna” (CLAUDE.md: nazwa podawana przez klienta i nieunikalna), „Brak normalizacji e-maila”
  (DTO używają `@NormalizeEmail`), „Brak ochrony przed CSV/formula injection w `/dashboard/export`” (jest w `escapeCsvField`), „Niepotwierdzona
  organizacja zajmuje domenę” (jest sprzątanie po 14 dniach), backlog rejestracji „pre-hijacking”.
- Akceptacja: każda wymieniona sekcja poprawiona albo usunięta, z odnośnikiem do wpisu w `docs/decisions.md`.

## C. Baza danych i CI

### B-020 Złożone FK `(organizationId, userId)` na tabelach z kolumną `userId`
- Etykiety: `P2`, `security`, `tech-debt`, `mod:db` · Źródło: README „Backlog bazy danych”
- Opis: `course_assignments`, `user_badges`, `password_reset_tokens`, `email_verification_tokens` mają FK tylko na `users(id)` (FK omijają RLS), więc baza
  nie pilnuje zgodności organizacji.
- Akceptacja: jedna migracja ze złożonymi FK `ON UPDATE NO ACTION` (indeks unikalny na `users` już jest), testy naruszeń w e2e.

### B-021 Sprawdzenie backfillu `notifiedAt` przy pierwszym wdrożeniu
- Etykiety: `P2`, `ops`, `mod:zgloszenia` · Źródło: `docs/phishing-simulations.md` „Znane ograniczenia”, `docs/decisions.md` D-046
- Opis: dane migracji nie są osiągalne w e2e.
- Akceptacja: przed pierwszym wdrożeniem na bazie z istniejącymi zgłoszeniami `SELECT count(*) FROM threat_reports WHERE kind='REAL' AND "notifiedAt" IS NULL` = 0.

### B-022 Sporadyczne „Jest did not exit one second after the test run has completed”
- Etykiety: `P3`, `tech-debt`, `mod:ci` · Źródło: `docs/phishing-simulations.md`, `docs/decisions.md` D-045
- Opis: ok. 3 z 8 pełnych przebiegów repliki CI, przy zielonych testach, zwykle w pierwszym przebiegu po świeżym starcie kontenerów.
  `--detectOpenHandles` niczego nie wykazał; podejrzenie: klient Redis/BullMQ z ponawianiem połączenia przy zimnym starcie.
- Akceptacja: przyczyna ustalona i usunięta albo udokumentowana; wracamy, jeśli CI zacznie padać.

### B-023 Testy e2e przeglądarkowe (Playwright) w CI
- Etykiety: `P3`, `tech-debt`, `mod:ci` · Źródło: README „Backlog CI/CD”, `docs/e2e-registration.md`
- Opis: `scripts/e2e-registration.mjs` uruchamiany ręcznie przed wdrożeniem.
- Akceptacja: job CI z przeglądarkami i zbudowanymi aplikacjami dla krytycznej ścieżki rejestracji.

### B-024 Retencja obrazów w GHCR
- Etykiety: `P3`, `ops`, `mod:ci` · Źródło: README „Backlog CI/CD”
- Opis: zostaje `:latest` i 3 najnowsze `sha-*`, więc wycofanie działa do 3 buildów wstecz; limit planu Free może być ciasny.
- Akceptacja: sprawdzenie zużycia w Settings → Packages, ewentualna zmiana `KEEP_SHA_TAGS`.

## D. E-learning, dashboard, gamifikacja

### B-030 Job oznaczający przypisania jako `OVERDUE`
- **Status: zamknięte inaczej** (2026-11-30, D-233): statusu nie zapisujemy (pole `status` steruje odtwarzaczem - `NOT_STARTED` = nierozpoczęte,
  m.in. przepinanie wersji D-177), „po terminie” liczymy wszędzie z `dueDate`; `overdueCount` w dashboardzie poprawiony. Job
  `training-reminders` wysyła przypomnienia.
- Etykiety: `P2`, `feature`, `mod:dashboard`, `mod:kursy` · Źródło: README „Backlog modułu dashboard/raporty”
- Opis: nic nie ustawia statusu `OVERDUE`, więc `overdueCount` jest praktycznie zawsze 0 (termin w przeszłości jest wykrywany po `dueDate`).
- Akceptacja: cykliczny job wg wzorca z CLAUDE.md „Zadania w tle” (idempotentny, `runInOrgContext`, test z zamrożonym zegarem, izolacja A/B).

### B-031 Endpointy administracyjne do kursów i przypisań
- Etykiety: `P2`, `feature`, `decision-needed`, `mod:kursy` · Źródło: README „Backlog modułu kursów e-learningowych”
- Opis: brak tworzenia `Course` i przypisywania `CourseAssignment` (testy seedują przez Prisma). Potrzebny panel ORG_ADMIN/SUPER_ADMIN.
- Akceptacja: decyzja o zakresie i rolach; endpointy z testami A/B; walidacja `contentBlocks` (nieznany `block.type` nie jest cicho pomijany).

### B-032 `ON DELETE CASCADE` z `courses` do `course_assignments`: RESTRICT + archiwizacja
- **Status: RESTRICT zrobione** (silnik scen, migracja `course_versions`, D-051: `course_assignments` → `courses` i → `course_versions`). Archiwizacja kursów
  (zamiast usuwania) zostaje otwarta.
- Etykiety: `P3`, `tech-debt`, `mod:kursy`, `mod:db` · Źródło: README
- Opis: usunięcie kursu bezpowrotnie kasuje wyniki wszystkich organizacji (ważne dla audytów zgodności).
- Akceptacja: `RESTRICT` i archiwizacja kursów przed powstaniem endpointu usuwającego.

### B-033 Trend ukończenia szkoleń z tabeli historii
- Etykiety: `P3`, `tech-debt`, `mod:dashboard` · Źródło: README „Executive Dashboard”
- Opis: trend liczony wstecz z `createdAt`/`completedAt`; twarde usunięcie pracownika usuwa jego wkład z historii.
- Akceptacja: migawki (np. `compliance_snapshots` zasilane jobem) z RLS i testami.

### B-034 Agregacja `users-status` w SQL
- Etykiety: `P3`, `tech-debt`, `mod:dashboard` · Źródło: README
- Opis: sortowanie i paginacja w pamięci (OK dla setek-tysięcy użytkowników).
- Akceptacja: przeniesienie do SQL przy przekroczeniu skali, benchmark przed/po.

### B-035 Wyjaśnienie odpowiedzi w feedbacku kursu
- **Status: częściowo** (silnik scen, D-051): nowe typy zwracają wyjaśnienia po ukończeniu bloku (`lastResult.detail`, rozwiązanie zadania tekstowego po
  wyczerpaniu prób). Dla QUIZ/BRANCHING_SCENARIO `feedback` opcji NIE wychodzi (projekcja klienta go wycina) i nadal nie ma go w odpowiedzi po zapisie.
- Etykiety: `P3`, `feature`, `mod:kursy` · Źródło: README „Backlog modułu kursów”
- Opis: `FeedbackPanel` pokazuje tylko „Poprawna/Niepoprawna”; wyjaśnienie wymaga nowego pola DTO bez ujawniania klucza odpowiedzi przed odpowiedzią.
- Akceptacja: pole wyjaśnienia w `submitBlockProgress`, test braku wycieku klucza, UI.

### B-036 Prawdziwe drag&drop z oceną i realny tracking wideo
- Etykiety: `P3`, `feature`, `mod:kursy` · Źródło: README
- Opis: `DragAndDropBlock` to uproszczenie (backend go nie ocenia), a obejrzenie wideo jest tylko kosmetyczne.
- Akceptacja: rozszerzenie `evaluateBlock` i frontendu razem; decyzja, czy wideo ma być weryfikowane.

### B-037 Gamifikacja: edycja imienia i nazwiska, `startedAt`, kolejne zdarzenia XP
- Etykiety: `P3`, `feature`, `mod:gamifikacja` · Źródło: README „Moduł grywalizacji”
- Opis: brak endpointu ustawiającego `firstName`/`lastName` (leaderboard używa inicjałów z e-maila); brak `startedAt` na `CourseAssignment` (odznaka
  `SPEED_DEMON`); odznaki tylko przy ukończeniu kursu; `AVATAR_PRESETS` bez metadanych.
- Akceptacja: osobne zgłoszenia na każdy punkt po decyzji o kolejności.

### B-236 Misja tygodniowa na starcie pracownika
- Etykiety: `P3`, `feature`, `mod:gamifikacja` · Źródło: makieta „Moduły” (D-340, decyzja właściciela 2026-12-14: do backlogu, bez mocków)
- Opis: karta „Misja tygodniowa” (np. „Ukończ 1 moduł 0/1”, „Zgłoś podejrzany mail 0/1”, „Pozostało X dni”) - cele tygodnia nie istnieją w systemie.
- Akceptacja: definicja celów i okna tygodnia (strefa organizacji), liczenie w API pod RLS (endpoint z testem izolacji A/B), ewentualna nagroda XP
  (idempotentna), karta w prawej kolumnie `/courses`.

## E. Frontend

### B-040 Odświeżanie sesji na stronie głównej `/`
- Etykiety: `P3`, `tech-debt`, `mod:web` · Źródło: README „Backlog frontendu”
- Opis: ORG_ADMIN z ważnym refresh tokenem po wygaśnięciu access tokena trafia z `/` na `/courses` zamiast `/dashboard`.
- Akceptacja: `/` w matcherze middleware z odświeżaniem tokenu przed decyzją o przekierowaniu.

### B-041 Test spinający `PROTECTED_ROUTES` z `homePathForRole`
- Etykiety: `P3`, `tech-debt`, `mod:web` · Źródło: README
- Opis: zmiana ról w middleware bez zmiany `home-path.ts` kończy się wylogowaniem tuż po zalogowaniu.
- Akceptacja: eksport `PROTECTED_ROUTES` i test, że dla każdej roli strona startowa mieści się w dopuszczonych trasach.

### B-088 Ostrzeżenie w UI, gdy wylogowanie nie unieważniło sesji w API (`sessionRevoked: false`)
- Etykiety: `P2`, `security`, `mod:web` · Źródło: przegląd bezpieczeństwa PR „menu użytkownika w Topbarze”
- Opis: trasa BFF `apps/web/src/app/api/auth/logout/route.ts` zwraca `{ success: true, sessionRevoked: false }`, gdy `apps/api` nie
  potwierdziło unieważnienia (5xx, 429, timeout, awaria sieci). Cookies są wtedy i tak czyszczone, ale refresh token w bazie pozostaje
  ważny aż do naturalnego wygaśnięcia (do 7 dni). Wspólny hook `apps/web/src/lib/use-logout.ts` (UserMenu w Topbarze, PendingHeader) nie
  czyta odpowiedzi, więc użytkownik dostaje ciche „wylogowano” - istotne na komputerze współdzielonym. Stan sprzed tej zmiany (ten sam
  brak był w PendingHeader), ale menu w Topbarze jest teraz głównym punktem wylogowania w aplikacji.
- Akceptacja: `useLogout` czyta `sessionRevoked` z odpowiedzi; przy `false` użytkownik widzi ostrzeżenie (np. na `/login`) z odnośnikiem
  do „Wyloguj wszędzie” (`/api/auth/logout-all`, ekran ustawień); test dla obu wariantów odpowiedzi.

### B-042 Współdzielone DTO w `packages/shared`
- Etykiety: `P3`, `tech-debt`, `mod:web` · Źródło: README
- Opis: frontend ręcznie duplikuje typy DTO z API (dashboard, kursy, import, phishing) - ryzyko rozjazdu przy zmianie backendu.
- Akceptacja: przeniesienie współdzielonych DTO, kompilacja obu workspace'ów, brak duplikatów.

### B-096 Dymek podpowiedzi (`Hint.tsx`, dawniej `MascotOverlay.tsx`) może nie ogłosić PIERWSZEGO komunikatu na bloku
- Etykiety: `P2`, `bug`, `mod:web` · Źródło: dwa niezależne review (code-reviewer + a11y) fix-passu `feat/player-stage` po PR #44
- Aktualizacja (D-093): problem przeszedł 1:1 na `player/Hint.tsx` - `Hint` zwraca `null` bez tekstu, a `PlayerStage.tsx` przekazuje
  `hint` tylko wtedy, gdy jest; poniższy opis (nazwy sprzed D-093) dotyczy dziś `Hint`/`hint` zamiast `MascotOverlay`/`mascot`.
- Opis: `<p role="status" aria-live="polite">` montuje się RAZEM z treścią (`{mascot && <MascotOverlay .../>}` w
  `PlayerStage.tsx`, `{text && <p role="status">...}` w środku) - czytniki ekranu z reguły NIE ogłaszają żywego
  regionu, który pojawił się w DOM już wypełniony, tylko kolejne ZMIANY treści już zamontowanego regionu. Blok bez
  `idleMascot` (np. QUIZ, `showingFeedback`) nie renderuje `MascotOverlay` wcale, więc PIERWSZA reakcja maskotki na
  takim bloku montuje komponent od zera z tekstem już w środku - i może przepaść dla czytnika ekranu.
- Akceptacja: `role="status"` (pusty, bez tekstu) montuje się i zostaje w DOM niezależnie od tego, czy jest aktualnie
  `pose`/`text` (albo świadomie inny mechanizm dający ten sam efekt); tekst wstawiany PO montażu regionu, nie razem z
  nim; test odtwarzający przejście "brak maskotki -> pierwsza reakcja z tekstem" (nie tylko "maskotka od razu z
  tekstem", jak dziś w `MascotOverlay.test.tsx`).

### B-097 Zamknięcie transkrypcji/notatnika przy zmianie bloku może ukraść fokus nowo ustawionemu nagłówkowi
- Etykiety: `P2`, `bug`, `mod:web` · Źródło: j.w.
- Opis: `TranscriptPanel.tsx`/`NotesDrawer.tsx` oddają fokus na swój `triggerRef` przy KAŻDYM przejściu otwarty ->
  zamknięty, także gdy zamknięcie nie jest efektem bezpośredniej akcji użytkownika (np. `useNarrationBar.ts` zamyka
  transkrypcję przy zmianie `resetKey` - nowy blok). `CoursePlayer.tsx` w tym samym cyklu renderu przenosi fokus na
  nagłówek nowego bloku (`headingRef`) - jeśli transkrypcja była otwarta, efekt zwracający fokus na "Transkrypcja"
  odpala się PO tym i przestawia fokus z powrotem na dolny pasek, więc czytnik ekranu nie ogłasza nowego bloku.
- Akceptacja: fokus wraca na trigger WYŁĄCZNIE, gdy zamknięcie jest efektem interakcji użytkownika z samym panelem
  (np. fokus w chwili zamknięcia leżał wewnątrz panelu) - nie przy zamknięciu "z zewnątrz" (zmiana bloku); test na
  oba przypadki.

### B-098 `Hint.tsx` (dawniej `MascotOverlay`): po "Zwiń" fokus zostaje na niewidocznym przycisku, bez wskaźnika fokusu
- Etykiety: `P3`, `decision-needed`, `mod:web` · Źródło: a11y review fix-passu `feat/player-stage` po PR #44
- Aktualizacja (D-093): dotyczy dziś przycisku „Zwiń podpowiedź” w `player/Hint.tsx` (oba warianty); „ikona maskotki” niżej = ikona
  żarówki „Pokaż podpowiedź”.
- Opis: świadoma decyzja tej rundy poprawek - zwinięcie dymka NIE przenosi fokusu (nie jest to modal, brak
  semantyki "powrotu"). Skutek uboczny: klawiaturowy użytkownik, który aktywował "Zwiń" (albo miał tam fokus, gdy
  odpalił się 8-sekundowy auto-collapse), zostaje z fokusem na przycisku, który zaraz potem znika wizualnie
  (`opacity-0`, `max-h-0`) - WCAG 2.4.7/2.4.11 (widoczny fokus). Przeniesienie fokusu na (widoczną) ikonę maskotki
  rozwiązałoby to bez łamania decyzji "nie przenoś fokusu przy zwinięciu" w duchu (ikona to SIBLING, nie "powrót" do
  triggera modala) - wymaga jednak decyzji właściciela produktu, bo to zmiana zachowania ustalonego w tej rundzie.
- Akceptacja: decyzja w `docs/decisions.md`, potem implementacja i test.

### B-099 Drobne porządki w odtwarzaczu kursu (`feat/player-stage`) - bez wpływu na zachowanie
- Etykiety: `P3`, `tech-debt`, `mod:web` · Źródło: code review fix-passu `feat/player-stage` po PR #44
- Opis: kilka drobiazgów znalezionych przy okazji, żaden nie zmienia obserwowalnego zachowania: (1) `MascotOverlay.tsx`
  dymek w stanie zwiniętym ma jednocześnie bazowe `pointer-events-auto` i warunkowe `pointer-events-none` - w
  Tailwind v3 klasa zdefiniowana później w arkuszu wygrywa niezależnie od kolejności w `className`, więc efekt jest
  dziś poprawny, ale zapis wprowadza w błąd przy czytaniu. (2) `MascotOverlay.tsx`: `aria-label="Fooli - pokaż
  wiadomość"` na ikonie zostaje taki sam też przy ROZWINIĘTYM dymku, gdzie klik w ikonę nic nie robi. (3)
  `PlayerStage.tsx`: klasa `w-full` na `<main>` jest martwa (`.player-frame` w `globals.css` i tak narzuca szerokość);
  `titleId` jest sztywnym stringiem zamiast `useId()`. (4) `NotesDrawer.tsx`: selektor pułapki fokusu
  (`a[href], button:not([disabled])`) pominie `input`/`textarea`/`select`/`[tabindex]`, gdyby `NotesPanel` kiedyś
  dostał taką zawartość.
- Akceptacja: każdy punkt osobnym, małym PR-em albo przy najbliższej zmianie dotykającej dany plik.
- Aktualizacja (D-093): `MascotOverlay.tsx` zastąpił `player/Hint.tsx`. (1) dotyczy dziś dymku w `Hint.tsx` (ten sam zapis klas);
  (2) zrobione - przy rozwiniętym dymku ikona „Pokaż podpowiedź” jest `sr-only` i poza kolejnością Tab (`tabIndex=-1`).

### B-100 Łańcuch wysokości sceny (SCENE_HOTSPOTS, 16:9) - weryfikacja w prawdziwej przeglądarce
- Etykiety: `P2`, `tech-debt`, `mod:web` · Źródło: code review fix-passu `feat/player-stage` po PR #44; zależne od `B-085`
- Status: zrobione (PR #49, `scripts/layout-check.mjs`) - `layout-check.mjs` sprawdza w prawdziwej
  przeglądarce (Playwright, nie jsdom) na wszystkich 4 viewportach (w tym 844x390, telefon w poziomie), że obraz
  sceny głównej mieści się w obszarze bloku bez przewijania (sprawdzenie „e” tego skryptu) - NIEZALEŻNIE od B-085,
  bo strona `apps/web/src/app/dev/player-harness/page.tsx` nie potrzebuje backendu (treść wprost z packages/content).
  Uruchamiane dziś ręcznie przed pushem (CLAUDE.md, reguła 12), nie automatycznie w CI - patrz B-101.
- Opis: `SceneHotspotsBlock.tsx` dostał w PR-ie `feat/player-stage` pełny łańcuch `min-h-0`/`flex-1`, pokryty testem
  na KLASACH (`Investigation.test.tsx`), ale pudełko aspect-ratio jest elementem flex w wierszu (szerokość `auto`,
  zależna od intrinsic size obrazu) - test jednostkowy w jsdom nie może potwierdzić, że scena faktycznie mieści się
  w pionie na niskim/wąskim viewporcie (telefon w poziomie, tryb pełnoekranowy). Wymagało realnej przeglądarki;
  `scripts/e2e-module-01.mjs` było wtedy zablokowane przez B-085 - `layout-check.mjs` (`fix/hotspot-card-fit`)
  obchodzi to ograniczenie, bo w ogóle nie potrzebuje backendu.
- Akceptacja: ✅ przebieg `layout-check.mjs` na niskim viewporcie (844x390, telefon w poziomie) potwierdza, że scena
  mieści się w pionie, nie tylko szerokością (sprawdzenie „e”) - zamiast e2e/ręcznego sprawdzenia z pierwotnej
  akceptacji, które nadal blokuje B-085.

### B-101 `layout-check.mjs` i `check-no-secrets-in-bundle.mjs` w CI
- Etykiety: `P2`, `tech-debt`, `security`, `mod:web`, `mod:ci` · Źródło: code review `fix/hotspot-card-fit` (druga
  runda) - bugi w container query/grid karty hotspotu, których żaden test jsdom nie mógł wykryć (jsdom nie liczy
  layoutu CSS); `scripts/check-no-secrets-in-bundle.mjs` dopisany przy przeglądzie bezpieczeństwa tego samego PR-a
  (dev/player-harness czyta treść modułu wprost z `packages/content` - test na stałe pilnuje, że sekrety treści
  (klucz odpowiedzi, `reactions.result`, podpowiedzi) nie trafiają do klienckiego bundla `apps/web/.next/static/`,
  niezależnie od tego, co ktoś zmieni w `page.tsx` w przyszłości).
- Opis: `scripts/layout-check.mjs` (Playwright, `apps/web/src/app/dev/player-harness/page.dev.tsx` za
  `NEXT_PUBLIC_DEV_HARNESS=1`, bez backendu) i `scripts/check-no-secrets-in-bundle.mjs` (wymaga
  `npm run build --workspace=apps/web`, bez i z `NEXT_PUBLIC_DEV_HARNESS=1` - patrz opis PR) uruchamiane dziś
  WYŁĄCZNIE ręcznie przed pushem PR-ów zmieniających układ odtwarzacza (CLAUDE.md, reguła 12) - nic nie pilnuje, że
  ktoś o tym nie zapomni. Docelowo osobne joby w `.github/workflows/build-images.yml` (albo kroki w `lint + testy`) -
  `layout-check.mjs` uruchamiany zawsze (tani - nie potrzebuje Postgresa/Redisa) albo warunkowo (pliki
  PlayerStage/SceneHotspotsBlock/karty/bottom sheet w diffie PR-a); `check-no-secrets-in-bundle.mjs` po
  `npm run build --workspace=apps/web` (oba warianty flagi) - zawsze, bo to bramka bezpieczeństwa, nie tylko UX.
- Akceptacja: oba skrypty w CI, czerwony blokuje merge tak samo jak `lint + testy`; CLAUDE.md reguła 12
  zaktualizowana (uruchomienie ręczne przestaje być jedyną linią obrony).

### B-102 Dymek maskotki (MascotOverlay.tsx) za wąski na telefonie w pionie
- Etykiety: `P3`, `bug`, `mod:web` · Źródło: `feat/player-portrait` - zauważone przy okazji (zrzuty
  `scripts/layout-check.mjs` dla 390x844/360x800), PRE-EXISTING (niezależne od tego PR-a - nikt wcześniej nie
  testował `MascotOverlay.tsx` na tak wąskim viewporcie, `max-w-[30%]` istniało już wcześniej).
- Opis: wrapper avatara+dymka ma `max-w-[30%]` (`MascotOverlay.tsx`) - na telefonie w pionie (scena ~390px
  szerokości) to ~117px na avatar (76px) + dymek razem, więc tekst dymka wychodzi skrajnie wąski i ucięty (jedno-
  dwuznakowa kolumna). `min-w-0`/`max-w-[280px]` na samym dymku nie pomaga, bo rodzic i tak ogranicza dostępną
  przestrzeń wcześniej.
- Akceptacja: dymek czytelny (rozsądna szerokość, bez wielowierszowego przycinania pojedynczych słów) na telefonie
  w pionie; test regresyjny albo dopisanie do `scripts/layout-check.mjs`.
- Aktualizacja (D-093): nakładka to dziś `player/Hint.tsx` (wariant `overlay`, dalej `max-w-[30%]`); zamiast avatara 76 px jest ikona
  36 px, a przy rozwiniętym dymku ikona jest `sr-only` - dymek ma więc prawie całe ~117 px, nadal wąsko. Otwarte.

### B-103 Dymek maskotki może wizualnie zachodzić na pierwszy chip stopki DIALOGUE
- Etykiety: `P3`, `bug`, `mod:web` · Źródło: `fix/dialogue-sticky-questions` - zauważone przy okazji (zrzuty
  `scripts/layout-check.mjs`, `1366x768-dialogue-00-start.png`), PRE-EXISTING geometria `MascotOverlay.tsx`
  (`bottom-3 left-3`, dymek rozwija się do ~280px w prawo od ikonki) w połączeniu z NOWĄ, zawsze widoczną stopką
  DIALOGUE (chipy pytań, `.pl-24 sm:pl-28` w `DialogueBlock.tsx` rezerwuje miejsce WYŁĄCZNIE na samą ikonkę, nie na
  rozwinięty dymek). Numer B-103 nadany przy rebase na `main` po zmergowaniu PR #51, który równolegle zajął B-102
  (`feat/player-portrait`) innym, niezależnym zgłoszeniem o tym samym komponencie.
- Opis: na starcie rozmowy (dymek jeszcze rozwinięty, przed 8 s auto-zwinięciem/pierwszym kliknięciem) pierwszy chip
  listy pytań bywa częściowo przykryty dymkiem maskotki - wizualnie nieczytelny/trudny do trafienia w tym miejscu
  (użytkownik klikający w przykrytą część widzi/dotyka dymek, nie chip - drugi klik trafia już poprawnie, bo pierwszy
  zwija dymek). Zautomatyzowany `scripts/layout-check.mjs` tego NIE łapie (Playwright klika w ŚRODEK bounding boksa
  chipa, który zwykle wychodzi poza obszar zachodzenia) - to czysto wizualny/UX problem, nie twardy blocker kliknięcia.
  Pełne rozwiązanie wymaga albo zarezerwowania ~400px (ikonka+pełna szerokość dymka - marnotrawne, gdy dymek
  zwinięty) albo zmiany w `MascotOverlay.tsx` (współdzielony przez wszystkie typy bloków - poza zakresem tego PR-a).
- Akceptacja: pierwszy chip nigdy nie jest wizualnie przykryty dymkiem maskotki, niezależnie od długości jego tekstu;
  test regresyjny (layout-check.mjs albo jsdom - bounding boxy się nie nakładają).
- **Rozwiązane (D-080, gałąź `fix/dialogue-polish`):** Fooli w DIALOGUE (`contentLayout='fill'`) nie jest już floating
  nakładką (`MascotOverlay.tsx`) - `DialogueBlock.tsx` renderuje `MascotBanner.tsx`, pasek w normalnym przepływie NAD
  nagłówkiem rozmowy, poza obszarem przewijania. Nic nie może już zachodzić na chipy, bo dymek nie jest już
  `position:absolute` - usunięty jest sam mechanizm, który powodował ten problem, nie tylko jego symptom. `.pl-24
  sm:pl-28` (rezerwacja miejsca na ikonkę we wcześniejszej wersji stopki) stała się zbędna i została usunięta razem
  z tą zmianą. (D-093: `MascotBanner.tsx` zastąpił pasek `player/Hint.tsx`, wariant `bar` - dalej w przepływie.)

### B-104 DIALOGUE na bardzo niskich/poziomych viewportach - pełne pokrycie WCAG 1.4.10
- Etykiety: `P3`, `a11y`, `mod:web` · Źródło: code review `fix/dialogue-sticky-questions` - `DialogueBlock.tsx`'s
  prompt/nagłówek rozmowy/stopka (chipy + ExploreFooter) są `shrink-0` (nie oddają miejsca wątkowi), więc na bardzo
  niskich viewportach (telefon w poziomie o małej wysokości) albo przy dużym powiększeniu przeglądarki suma ich
  wysokości może przekroczyć dostępną wysokość obszaru bloku (`overflow-clip`, bez fallbackowego scrolla całego
  panelu - to świadoma cecha `contentLayout='fill'`, nie bug). Rozważana doraźna rezerwacja minimalnej wysokości
  wątku (`min-h-[…]`) świadomie ODRZUCONA (druga runda code review): obcinałaby stopkę (JEDYNE kontrolki rozmowy -
  chipy, "Następna kwestia") WCZEŚNIEJ niż zwykłe `min-h-0`, tracąc kontrolki zamiast tylko historii wątku - zostaje
  `min-h-0`, priorytet ma stopka, wątek jako pierwszy oddaje miejsce. **Zaktualizowane (`fix/dialogue-polish`,
  D-080):** przybył JESZCZE JEDEN `shrink-0` element nad nagłówkiem rozmowy - `MascotBanner` (`{!review &&
  <MascotBanner/>}`, `mb-3`), renderowany gdy blok ma mascota - suma `shrink-0` elementów rośnie, więc dolna granica
  wysokości viewportu, przy której wątek/stopka stają się nieosiągalne, jest teraz WYŻSZA (problem bardziej
  prawdopodobny, nie mniej) niż w chwili zgłoszenia tego wpisu (od D-093 ten pasek to `Hint` wariant `bar` - niższy, bez avatara).
  **Zaktualizowane (`feat/dialogue-chat`, D-087):** „Następna kwestia”
  usunięte; przy wysokości ≤ 500 px nagłówek rozmowy znika, a chipy są w jednym przewijanym rzędzie - na 844x390 wątek ma ~120 px
  (layout-check sprawdza ≥ 80 px); zostaje duże powiększenie przeglądarki. Nie zmienia to akceptacji niżej, tylko fakt, że
  zmierzona granica musi uwzględnić też ten pasek.
- Opis: żaden test (`layout-check.mjs`, `DIALOGUE_VIEWPORTS`) nie sprawdza dziś niskiego/poziomego viewportu ani
  symulacji powiększenia przeglądarki w trakcie rozmowy z wieloma pytaniami - nieznana jest faktyczna dolna granica,
  przy której wątek (a docelowo i stopka) staje się nieosiągalny. Pełne rozwiązanie wymaga decyzji projektowej (np.
  składany/mniejszy nagłówek rozmowy poniżej pewnej wysokości, albo dodatkowy fallback scroll całego bloku na bardzo
  małych viewportach) - poza zakresem tego PR-a.
- Akceptacja: zmierzona i udokumentowana najniższa obsługiwana wysokość viewportu (albo poziom powiększenia) dla
  DIALOGUE; test w `layout-check.mjs` pokrywający tę granicę; jeśli granica jest zbyt wysoka (WCAG 1.4.10 wymaga
  wsparcia do 256px wysokości przy standardowym zoomie), projekt UI stopki/nagłówka na niskich wysokościach.

### B-105 Dwa niezależne żądania `GET /api/users/me/avatar` na każde wejście na `/courses/[id]`
- Etykiety: `P4`, `tech-debt`, `mod:web` · Źródło: code review `fix/dialogue-polish` - `Topbar.tsx` i `CoursePlayer.tsx`
  wołają `useMyAvatar()` NIEZALEŻNIE od siebie (żaden nie renderuje się na trasie odtwarzacza równocześnie z drugim
  dziś - `/courses/[courseId]` nie ma Topbara - ale każde WEJŚCIE na tę trasę z innej strony, która ma Topbar, to
  jedno żądanie tam + jedno tutaj, osobno). Nie jest to błąd (oba poprawnie się fetch'ują, oba poprawnie łapią
  `AVATAR_CHANGED_EVENT`), tylko zbędny duplikat żądania.
- Opis: naprawa wymaga wspólnego kontekstu/cache (np. `AvatarProvider` wysoko w drzewie, `useMyAvatar` czytający z
  kontekstu zamiast fetchować samodzielnie) - większa zmiana niż jest to wart ten PR. Przy tej samej okazji: `useMyAvatar`
  dziedziczy z `Topbar.tsx` istniejący, drobny wyścig - `AVATAR_CHANGED_EVENT`, który przyjdzie PRZED odpowiedzią
  własnego `fetch()`, zostaje nadpisany starszą wartością z tej odpowiedzi, gdy ona wreszcie dojdzie (potrzebna flaga
  "zdarzenie wygrało" albo ignorowanie odpowiedzi fetcha, gdy zdarzenie już nadpisało stan).
- Akceptacja: jedno żądanie `GET /api/users/me/avatar` na wejście na stronę, niezależnie od liczby konsumentów hooka;
  `AVATAR_CHANGED_EVENT` zawsze wygrywa z później rozstrzygającą się odpowiedzią fetch-a sprzed zdarzenia.

### B-106 Testy `scripts/content` czytają lokalny `.env.local`
- Etykiety: `P4`, `tech-debt`, `mod:content` · Źródło: `fix/company-name` - lokalnie 2 faile w `src/tts.test.ts`
  („tryb z kluczami bez konfiguracji”, „--assets --check --remote --storage r2 bez konfiguracji”), bo autor treści ma
  skonfigurowany `scripts/content/.env.local` i CLI ładuje z niego klucze, zamiast zgłosić ich brak. W CI (bez pliku) zielone.
- Opis: testy CLI mają izolować środowisko - nie czytać `.env.local` (np. wstrzykiwana ścieżka pliku env / flaga
  wyłączająca ładowanie w `main()`), żeby wynik nie zależał od maszyny.
- Akceptacja: `npm run test --prefix scripts/content` zielone także z uzupełnionym `scripts/content/.env.local`.

### B-107 Trasy BFF przepuszczają do przeglądarki pełną treść błędu z apps/api
- Etykiety: `P3`, `security`, `mod:web` · Źródło: security-review PR #55 (`feat/module-briefing`, uwaga L2), decyzja właściciela 2026-09-26
- Opis: trasy `apps/web/src/app/api/**` przy odpowiedzi błędu z API zwracają klientowi całe ciało (`NextResponse.json(data, { status })`).
  Dziś to standardowe błędy Nest (`message`, `code`) bez danych osobowych, ale przyszły błąd backendu z dodatkowymi polami trafiłby
  do przeglądarki bez filtra. Wzorzec jest wspólny dla wszystkich tras BFF (np. `users/me/avatar`, `users/me/display-name`).
- Akceptacja: wspólna funkcja w `apps/web/src/lib` przepuszczająca przy błędzie wyłącznie `message`/`code` (i status), użyta we
  wszystkich trasach BFF; test, że dodatkowe pola z ciała błędu API nie docierają do klienta.

### B-108 Teczka sprawy (DOSSIER): dostępność i podgląd ukończonego bloku
- Etykiety: `P3`, `a11y`, `mod:web` · Źródło: code-review PR 2 (`feat/dossier-folder`, uwagi 8-9), D-083
- Opis: (1) `role="tablist"` bez `aria-orientation` - przekładki są pionowe od `sm`, poziome na telefonie (strzałki działają w obu
  osiach, brakuje tylko atrybutu zależnego od układu); (2) `aria-pressed` na wierszu sugeruje przełącznik, którego nie da się
  wyłączyć, a ponowny klik w tę samą zwykłą linijkę nie ogłasza się (ten sam tekst w `role="status"`); (3) w trybie „Wstecz”
  wcześniej zebrane dowody nie są zakreślone (`noted` to stan lokalny), choć w teczce zakreślenie jest główną informacją.
- Akceptacja: `aria-orientation` zgodny z układem, semantyka wiersza bez fałszywego przełącznika i ponowne ogłoszenie komunikatu
  (test RTL); w podglądzie zakreślone wiersze z `progress.notes`/dowodów (test).

### B-109 Sceny odprawy (BRIEFING, D-084): czytelność na telefonie i drobne a11y/UX
- Etykiety: `P3`, `a11y`, `mod:web`, `mod:content` · Źródło: code-review `feat/briefing-scenes` (uwagi 2, 5, 11), layout-check 390×844
- Opis: (1) telefon w pionie: scena 16:9 w trybie „contain” ma ~200 px wysokości, więc tekst dymka i zadań dopasowuje się do ok. 8 px -
  mieści się, ale jest drobny (pod sceną zostaje dużo pustego miejsca); (2) karta sprawy: lista zadań (w scenie) jest w DOM przed
  sr-only „Sprawa nr …” i etykietą „Zadania” - czytnik czyta zadania przed nagłówkiem; (3) hotspot `telefon` obejmuje cały ekran
  telefonu z narysowanym „Odrzuć”, więc klik w „Odrzuć” odbiera połączenie (UX grafiki); (4) layout-check mierzy tylko kontekst
  reduced-motion (Chromium): sprawdza, że adres ma `#static` i obraz się ładuje, ale nie że animacja naprawdę stoi, ani zachowania
  `#static:target` w `<img>` w Safari/WebKit (drugą ochroną jest `@media (prefers-reduced-motion)` wewnątrz SVG).
- Akceptacja: na telefonie w pionie tekst kroku czytelny (np. dymek/zadania pod sceną przy małej wysokości sceny, decyzja UX); kolejność
  DOM: nagłówek sprawy przed zadaniami (test RTL); hotspot tylko na „Odbierz” albo „Odrzuć” usunięte z grafiki; przypadek bez
  reduced-motion w layout-check.

### B-110 Podgląd linku kursu (og:image) z miniatury PNG - ZAMKNIĘTE jako „wspólny og:image serwisu” (D-126)
- Etykiety: `P3`, `mod:web`, `mod:content` · Źródło: `feat/briefing-scenes` (F, miniatura modułu), D-084
- Rozstrzygnięcie (decyzja właściciela, 2026-09-30): strony kursów są za logowaniem, więc bot podglądu linków i tak dostaje stronę
  logowania - zamiast miniatur per kurs jedna grafika serwisu 1200×630 (`apps/web/public/og/og-unfooly.png`) w domyślnych metadanych
  layoutu i na stronach publicznych. Bez pola `thumbnailPng`, bez `generateMetadata` kursu, bez publicznego endpointu; PNG miniatur
  modułów nie są potrzebne (pliki od właściciela nie zostały opublikowane i nie ma ich już lokalnie).
- Opis: właściciel dostarczył `miniatura-wyludzone-haslo.png` (1600×900) na `og:image`, ale strona kursu nie ma dziś żadnych meta
  (`generateMetadata`), a karty kursu używają SVG. PNG nie jest w repo ani w magazynie (plik lokalny u właściciela).
- Akceptacja: `generateMetadata` dla strony kursu (tytuł, opis, `og:image` z PNG opublikowanego potokiem `--assets`, np. osobne pole
  `thumbnailPng` albo konwencja nazwy), test, że strony wymagające logowania nie ujawniają w meta treści kursu poza tytułem i miniaturą.

### B-111 Zbliżenie przedmiotu (D-086): odłożone uwagi z code review
- Etykiety: `P3`, `mod:web`, `mod:content` · Źródło: `feat/scene-zoom` (H), code review
- Opis: (1) przy oddalaniu grafika i przyciski znikają od razu (montowane warunkowo) - crossfade działa tylko przy wejściu;
  (2) transform kamery liczony raz w px - obrót telefonu/resize przy otwartym zbliżeniu zostawia przesunięcie; (3) warstwa
  overlay-stack nadal nazywa się `hotspotCard`; (4) walidacja nie sprawdza unikalności `openHotspot.id` względem `hotspot.id`;
  (5) CLAUDE.md reguła 12 wymienia „karty hotspotu/bottom sheeta” (do zmiany przez właściciela); (6) `content` przedmiotów z grafiką
  nie jest już pokazywany - wiedza z dawnych kart (np. „bank nigdy nie prosi o kod SMS”) żyje tylko w notatkach/rozmowach - przegląd
  treści modułu 1 pod tym kątem.
- Akceptacja: fade-out grafiki 200 ms przed oddaleniem (bez ruchu przy reduced-motion); przeliczenie kamery na `resize` albo
  zamknięcie zbliżenia; nazwa warstwy `sceneZoom`; test unikalności w `module.spec.ts`; decyzja treściowa co do `content`.

### B-112 safe-merge (D-085): uwagi z recenzji, poza zgodą na zmianę skryptu
- Etykiety: `P2`, `security`, `mod:infra` · Źródło: `chore/safe-merge` (G), security + code review, runda 3
- Opis: (1) **DDL poza katalogiem migracji:** `apps/api/src/scripts/content-import.ts` działa rolą migracyjną (`DATABASE_URL`, DDL) i
  rusza automatycznie po `migrate` przy wdrożeniu - PR dodający tam (albo w imporcie) `$executeRawUnsafe` z np. `DISABLE ROW LEVEL
  SECURITY` przeszedłby przez warunek 5; to samo dotyczy seedów (`apps/api/prisma/*.ts`) i przeniesienia schematu przez `apps/api/package.json`
  (pole `prisma.schema`). (2) Atrapa w `safe-merge.test.mjs` nadal obsługuje `git show` dowolnego pliku, a testy z SQL sugerują, że treść
  migracji ma znaczenie. (3) Lista chronionych ścieżek w CLAUDE.md (reguła 11) jest krótsza niż w kodzie/D-085. (4) `main` może się
  przesunąć między sprawdzeniem a merge (`--match-head-commit` przypina tylko HEAD PR).
- Akceptacja: decyzja właściciela; propozycja: `apps/api/src/scripts/**`, `apps/api/prisma/*.{ts,js}` i `apps/api/package.json` w
  `PROTECTED_PATHS` (docelowo własna rola bez DDL dla content-import); atrapa rzuca na `git show` inny niż skrypt; test `failures = []`
  dla samego `schema.prisma`; pełna lista w regule 11; wzmianka o oknie `main` w D-085.

### B-113 Komunikator (DIALOGUE, D-087): odłożone uwagi z code review
- Etykiety: `P3`, `mod:web` · Źródło: `feat/dialogue-chat` (I), code review
- Opis: (1) krok e2e „kwestia otwierająca jest pisana” usunięty ze `scripts/e2e-module-01.mjs` (wskaźnik żyje 0,7-2,2 s - wyścig przy wolnym
  starcie strony); pokrywa to test komponentu; (2) `__setGestureSeenForTests` eksportowany z modułu produkcyjnego `sfx.tsx`; (3) brak testu
  odmontowania bloku w trakcie „pisania” (onReady/notatka); (4) `aria-live` przy `role="log"` nadmiarowe.
- Akceptacja: e2e z wydłużonym opóźnieniem (parametr testowy) albo bez; helper testowy poza modułem; test odmontowania.

### B-114 Tablica śledcza (ORDERING, D-088): odłożone uwagi z code review
- Etykiety: `P3`, `mod:web`, `mod:content` · Źródło: `feat/evidence-board` (J), code review
- Opis: (1) telefon w poziomie (844x390): scena 16:9 ograniczona wysokością - tekst kart ~5 px (jest podpowiedź „Obróć telefon”, bez
  alternatywnego układu); (2) kolory spoza tokenów w cieniowaniu pinezek i liniaturze karty (`globals.css`), promień karty 4 px nie
  skaluje się z `--u`; (3) wyszukiwanie `caseNo` zdublowane (`CoursePlayer.tsx` i `BriefingBlock.tsx`) - wspólny helper; (4) warunek
  `boardFeedback` powiela warunek wyboru `stage`; (5) podgląd ORDERING bez `result.detail` (stary postęp) w układzie `fill` - tekst przy
  górnej krawędzi; (6) `feedbackSentence` dzieli zdania po kropce - skróty („np.”, „A.K.”) rozbiją zdanie; (7) długie elementy (schemat do
  300 znaków) i napisy zdjęć (40/60 znaków) ucinane bez ostrzeżenia - layout-check (b3) sprawdza tylko moduł 1; (8) wskaźnik
  przewijania tacki (dziś tylko licznik w etykiecie).
- Akceptacja: układ kompaktowy dla niskiej sceny (np. tacka jako panel boczny) albo decyzja „tylko pion”; tokeny cieniowania; helper
  `caseNoOf(blocks)`; walidacja treści: limit długości elementu ORDERING dopasowany do karty albo auto-dopasowanie czcionki (FitText).

### B-115 Zamknięcie sprawy (D-089): następna sprawa i odłożone uwagi
- **Status: zrobione (PR #62)** - rozstrzygnięte przez właściciela 2026-09-27: (3) nowa grafika raportu - 9 woreczków (mail, karteczka,
  wydruk, poczta głos., kalendarz, logi, WHOIS, SMS, tablica), liścik w prawej kolumnie strony (nic nie zasłania), nowe sloty pieczęci i
  liściku; (4) panorama raportu w pionie zatwierdzona bez podpowiedzi; (1) „Następna sprawa · wkrótce” i (2) czas „—” dla starych
  przypisań zostają jako zachowanie MVP.
- Etykiety: `P3`, `mod:web`, `mod:api`, `mod:content` · Źródło: `feat/case-closed` (K), D-089
- Opis: (1) „Następna sprawa” jest zawsze zamknięta („wkrótce”) - API nie zna kolejności spraw ani następnego przypisania; (2) przypisania
  rozpoczęte przed migracją `startedAt` pokazują czas „—”; (3) woreczki dowodów w grafice raportu (mail, karteczka, SMS, wydruk, logi,
  WHOIS) to wybór - dowody z telefonu, kalendarza i tablicy nie mają woreczka, a liścik komisarza (slot z treści) przykrywa szósty
  woreczek (WHOIS); (4) panorama raportu na telefonie w pionie nie ma podpowiedzi „przesuń” (jak `.scene-pan-hint` w scenie).
- Akceptacja: pole/endpoint „następna sprawa” (kolejność kursów w katalogu organizacji) i aktywny przycisk; decyzja treściowa o
  woreczkach/pozycji liściku (grafika albo slot); podpowiedź przesuwania w panoramie raportu z testem w layout-check.

### B-116 Ruch w odtwarzaczu - część 2 (D-090)
- **Status: (1) i (2) zrobione (`feat/player-motion-2`); (3) otwarte.**
- Etykiety: `P2`, `mod:web`, `mod:content` · Źródło: `feat/player-motion` (B), plan właściciela
- Opis: czekało na merge zamknięcia sprawy (#65 - te same pliki): (1) stempel PRIORYTET w grafice akt spada (scale 1.4 → 1, rotate −12°,
  lekki bounce, 350 ms) - animacja jednorazowa w klocku sceny (`props-odprawa.ts`, klasa w `compose.ts`, rebuild i publikacja scen);
  (2) koniec modułu: pasek postępu poziomu (600 ms), pop odznaki (.6 → 1.08 → 1), jednorazowe konfetti w kolorach marki (accent,
  accent-soft, success, #FFE066), max 30 cząstek, 1,2 s - na ekranie zamknięcia (`CaseClosedScreen`); reduced-motion bez konfetti.
  (3) Drobne z części 1: szuflada notatnika bez fade (zostaje wysuwana, 200 ms); starsze animacje (odprawa, teczka, czat: 260/280 ms,
  `ease-out`) i zmienne `--motion-*` jeszcze nie czytane przez CSS - przejście na tokeny; lot dowodu startuje ze środka przycisku, nie
  z punktu kursora.
- Akceptacja: jak w specyfikacji B; test reduced-motion, layout-check (brak przesunięć układu przy konfetti), e2e modułu 1.

### B-117 Kopia zapasowa bazy produkcyjnej (postgres_data) - KOD GOTOWY (D-136), wdrożenie na VPS i próba odtworzenia: właściciel (docs/ops/BACKUP.md)
- Etykiety: `P1`, `ops`, `mod:db` · Źródło: `chore/disk-hygiene` (D), docs/ops/DISK.md
- Opis: wolumen `postgres_data` na VPS nie ma kopii zapasowej - awaria dysku, pomyłka (`down -v`, `volume prune`) albo błąd migracji
  oznacza nieodwracalną utratę danych klientów. Skrypty w `scripts/ops` mają zakaz czyszczenia wolumenów (test w CI), ale to tylko
  bariera przed pomyłką.
- Akceptacja: codzienny `pg_dump` (rola z prawem odczytu, poza RLS tylko przez jawny wyjątek) do magazynu poza VPS (np. R2, szyfrowany,
  retencja 14 dni), procedura odtworzenia sprawdzona na kopii, alarm przy nieudanym backupie; wpis w checkliście RODO (retencja kopii).

### B-118 Okno przeglądarki (D-094): tekst ostrzeżenia z treści i odłożone uwagi z code review
- Etykiety: `P3`, `feature`, `mod:kursy` · Źródło: code review `feat/browser-evidence` (D-094)
- Opis: (1) ostrzeżenie po rozstrzygnięciu zadania z `frame: "browser"` ma stały tekst odtwarzacza („Ta strona podszywa się pod bank”,
  „kodów z SMS-ów”) - każde przyszłe zadanie z tą oprawą (np. fałszywe logowanie do poczty albo kuriera) dostałoby komunikat o banku,
  a wersje treści są niemutowalne; (2) w oknie komunikat złej próby (`role="status"`, montowany warunkowo), licznik prób (`aria-live`) i
  pasek podpowiedzi mogą ogłosić złą próbę 2-3 razy - lepszy jeden stały region; (3) layout-check nie sprawdza ścieżki „wyczerpane próby
  z rozwiązaniem w pasku adresu” (dziś ten sam adres co przy poprawnej odpowiedzi); (4) `browserHistory` ma martwą gałąź `hot` (bez
  wpływu na SVG).
- Akceptacja: (1) opcjonalny tekst ostrzeżenia w treści (np. `frame: { kind: "browser", warning: {...} }`, pole ujawniane dopiero po
  rozstrzygnięciu - z odpowiedzi `/attempt`, bo może zawierać fałszywą domenę) albo neutralny tekst domyślny; (2) jeden region live w
  oknie z testem; (3) przypadek w sekcji `browser`; (4) uproszczenie bez zmiany SVG (test identyczności).

### B-119 Resztki maskotki po D-096 (pliki chronione i schemat)
- Etykiety: `P3`, `tech-debt`, `mod:kursy`, `mod:ci` · Źródło: `refactor/remove-mascot-content` (D-096)
- Opis: (1) `.dockerignore` ma dwie martwe linie `packages/content/mascot/*` - plik jest chroniony (reguła 11, safe-merge), więc zostały;
  przy tej samej zmianie warto dopisać `apps/web/public/mascot/` (stara lokalna kopia SVG, której już nic nie czyści, trafiłaby do obrazu
  z lokalnego `docker build`; CI buduje z czystego checkoutu - bez skutku);
  (2) `MASCOT_POSES`, `mascotSchema` i opcjonalne `pose` w `reactions` zostają w schemacie dla starszych wersji treści (`course_versions`
  są niemutowalne); (3) `RESERVED_SLUGS` w `scripts/content/src/hash.ts` nadal zastrzega slug `mascot` (nieszkodliwe).
- Akceptacja: (1) usunięcie linii przy najbliższej zmianie `.dockerignore` przez człowieka; (2) usunięcie pól ze schematu dopiero, gdy
  żadna wersja kursu w bazie ich nie używa (zapytanie na `course_versions` przed zmianą) - osobna decyzja.

### B-120 Sceny pionowe (D-098): ścieżka zastępcza i odłożone uwagi z code review
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: code review `feat/portrait-scenes` (D-098)
- Opis: (1) moduł BEZ `closing.portrait` na niskim telefonie w pionie (360x740) - panorama raportu daje wnioski ~9,7 px (próg 11 px
  ustalono dla 390x844; zachowanie sprzed D-098 - moduł 1 ma już raport pionowy); (2) obrót w oknie 600 ms podpisu (etap `signing`)
  przewija panoramę według slotów poprzedniej orientacji (w pionie bez przewijania - kosmetyka); (3) rotacja nie jest sprawdzana w CI
  (layout-check poza CI - B-101), w vitest są testy ResizeObservera dla sceny i ceremonii; (4) layout-check sprawdza pionowe zamknięcie
  tylko z wnioskami modułu 1 (3 krótkie) - przypadek maksymalny schematu (5 x 120 znaków: lista przewijana, limit 30dvh) bez przebiegu w
  prawdziwej przeglądarce.
- Akceptacja: (1) wnioski pod raportem w HTML także w panoramie (wszystkie moduły) albo próg per wysokość; (2) sloty z bieżącej orientacji
  w chwili przewijania; (3) po B-101; (4) wariant harnessu z najdłuższymi wnioskami (np. `?longLessons=1`) i (z6) na 360x740.

### B-121 Końcowe podsumowanie na telefonie (D-099): odłożone
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: `feat/mobile-summary` (D-099)
- Opis: (1) pionowy zygzak tablicy w `lib/evidence-board.ts` (`boardLayout(..., 'portrait')`) nie jest już używany przez UI (telefon w pionie
  ma listę) - martwy kod z testami; (2) `.mobile-readable` obejmuje tylko bloki od rekonstrukcji do końca - reszta modułu na telefonie ma
  nadal tekst 12-14 px (scena, rozmowa, teczka, mail) i nie jest objęta audytem `auditMobileView`; (3) lista tablicy nie ma przeciągania
  palcem (tylko stuknięcia; myszą - tak).
- Akceptacja: (1) usunięcie gałęzi portrait z `boardLayout` albo decyzja o jej zostawieniu; (2) decyzja właściciela, czy 15 px obowiązuje w
  całym module - wtedy `readableOnPhone` dla wszystkich bloków i sekcja layout-check na cały moduł; (3) tylko jeśli testy z użytkownikami
  pokażą potrzebę.
- **Pkt 2 zrobiony (D-103, `feat/mobile-module-15px`, decyzja właściciela 2026-09-28):** `.mobile-readable` na całej ramce odtwarzacza,
  sekcja layout-check `mobile-module` (s1-s3, s5 w każdym bloku modułu 1 na 390x844 i 360x740). Pkt 1 i 3 zostają. Nowy pkt 4 (code
  review D-103): `mobile-module` nie sprawdza ekranów wyniku bloków modułu 1 (FeedbackPanel, podgląd „Wstecz”) ani bloków spoza modułu 1
  (QUIZ, DRAG_AND_DROP, TABS, VIDEO, EMBEDDED_HTML) - reguła CSS je obejmuje, audyt nie; akceptacja: sekcja z fixturą `fullBlocks()` w
  harnessie.
- **Pkt 1 nie dotyczy (D-105, `fix/phone-review-board`):** tablica w pionie wróciła na korek - gałąź portrait `boardLayout` (teraz jedna
  kolumna zygzakiem) znowu jest używana. **Pkt 3 przeformułowany:** tablica zygzakiem na telefonie nie ma przeciągania palcem (tylko
  stuknięcia: ślad, potem pole; myszą - tak) - bez zmian w akceptacji.

### B-122 Easter egg (D-100): odłożone uwagi z review
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: code review `feat/easter-egg-game` (D-100)
- Opis: ~~(1) ogólne id w SVG ikony `game` (`sky`, `ic`)~~ - **nie dotyczy** (sprawdzone w `feat/transparent-zooms`, D-101): kompozytor
  (`compose.ts`, `scopeIds`) dopisuje do każdego lokalnego id i `url(#…)` sufiks id elementu sceny (`sky-gra`, `ic-gra`), więc id się nie
  dublują; (2) sekcja „Wyróżnienia” jest tylko w panelu notatnika, nie w blokach NOTEPAD/SUMMARY (zgodne z „ukrytym” charakterem - do
  potwierdzenia przez właściciela).
- Akceptacja: (2) decyzja właściciela.

### B-123 Okna na ekranach i w pionie (D-104): odłożone uwagi z review
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: code review `fix/phone-review-windows` (D-104)
- Opis:
  1. `SceneHotspotsBlock` mierzy pion sceny własnym `ResizeObserver` (widok montuje się warunkowo), a nie przez `usePortraitContainer`.
     Warto rozszerzyć hook o zewnętrzny ref/zależności i używać go w obu miejscach.
  2. Klocki `mailWindowPortrait` i `browserHistoryPortrait` zawijają tekst po liczbie znaków. Tytuły i adresy historii w ogóle się nie
     zawijają, a `📎` zależy od czcionki emoji urządzenia. Przy treści modułu 1 wszystko się mieści.
- Akceptacja:
  - (1) jeden hook, testy bez zmian;
  - (2) zawijanie po szacowanej szerokości albo walidacja długości w teście kompozytora; spinacz narysowany ścieżką.

### B-124 Tablica zygzakiem (D-105): odłożone uwagi z review
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: code review `fix/phone-review-board` (D-105)
- Opis:
  1. Obrót (tablet z klawiaturą) montuje przyciski tacki i „Sprawdź trop” od nowa - fokus spada na `body`.
  2. Podpowiedź obrotu (`cramped`) liczy szerokość sceny z korzenia bloku (z promptem), nie ze sceny - przy 844×390 bez skutku (prompt
     `sr-only`).
  3. Przeciąganie myszą w pionie nie przewija sceny przy krawędzi; pióro w pionie dostaje `pointercancel` (`touch-pan-y`).
  4. Tabliczka tytułu bez limitu szerokości - bardzo długi `caseNo` nachodziłby na zdjęcie początku.
  5. W pionie etykieta i podpis zdjęcia mają ten sam rozmiar (15 px) - słabsza hierarchia.
  6. layout-check nie sprawdza przewinięcia kontenera sceny po wyborze śladu (Playwright sam przewija pole przed kliknięciem).
- Akceptacja: poprawki z testem albo decyzja, że zostają.

### B-125 `scripts/e2e-registration.mjs` nieaktualny względem odtwarzacza
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: `fix/single-next` (D-106)
- Opis: skrypt (ręczny, poza CI) klika „Kontynuuj” w blokach eksploracyjnych i czeka na „Blok ukończony.” po nich, a mierzy pasek
  przez `.sticky`. Tego wszystkiego odtwarzacz nie ma od czasu gotowości przez pasek (`onReady`) i ramki `PlayerStage`. W D-106
  poprawione tylko miejsca jednego „Dalej” (zadanie tekstowe, „Ukończyłem”, „Zakończ sprawę”).
- Akceptacja: pełne przejście skryptu na lokalnym stosie.

### B-126 Jeden „Dalej” (D-106): odłożone uwagi z review
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: code review `fix/single-next` (D-106)
- Opis:
  1. Fokus po podpisie raportu (`CaseClosedScreen.sign`) szuka „Wróć do biblioteki” w DOM powłoki (`querySelector`) - czyściej ref
     z `PlayerStage`/`CoursePlayer`.
  2. Puls „Dalej” pojawia się też przy wejściu w podgląd „Wstecz” (tam „Dalej” staje się aktywny) - można ograniczyć do gotowości
     i wyniku.
  3. `readySubmit` zamyka `preference.enabled` z chwili zgłoszenia gotowości - przełączenie lektora przed „Dalej” daje nieaktualną
     decyzję o autoodtwarzaniu następnego bloku (kosmetyka).
  4. Nieaktywny „Dalej” (`disabled`) nie jest osiągalny Tabem, więc podpowiedź w `aria-describedby` słyszy tylko ktoś, kto do niego
     trafi - rozważyć `aria-disabled` z fokusem.
  5. Brak testu ostatniego kroku odprawy z niewczytanym obrazem (gotowy od wejścia, bez cta).
- Akceptacja: poprawki z testem albo decyzja, że zostają.
- **Status: (2) i (5) zrobione** (V, `chore/pre-module-2`): puls i ogłoszenie „Dalej” tylko przy gotowości i wyniku (`announceForward`,
  bez podglądu „Wstecz”) z testem; test ostatniego kroku odprawy z niewczytanym obrazem. (1), (3), (4) otwarte (ponad 15 min każde).

### B-127 Zamknięcie sprawy w pionie (D-107): odłożone
- Etykiety: `P3`, `ux`, `mod:kursy` · Źródło: code review `fix/phone-review-closing` (D-107)
- Opis:
  1. Nagroda (awans na poziom, nowe odznaki) na telefonie w pionie jest tylko w opisie dla czytnika - wzrokowo niewidoczna (spod
     raportu zniknął pasek poziomu i odznaki, D-107). Pomysł: slot na odznakę/awans w grafice raportu albo krótki toast przy ceremonii.
  2. Wnioski w slocie pionowego raportu (min. 15 px, `overflow-hidden`) - bardzo długie wnioski innego modułu ucięłyby się bez
     sygnału; layout-check pilnuje tylko modułu 1. Limit długości `lessons` w walidacji treści albo test w `odprawa.test`.
- Akceptacja: (1) decyzja właściciela; (2) walidacja albo test.
- **Status: (1) zrobione** (V, `chore/pre-module-2`, decyzja właściciela): toast nagrody nad dolnym paskiem w pionie (awans poziomu i nowe
  odznaki, 2,5 s, reduced-motion bez animacji, `aria-hidden` - czytnik ma opis raportu), styl jak karta trofeum. (2) otwarte.

### B-128 Drugi moduł: narzędzia i otwarte kwestie treści (D-108)
- Etykiety: `P2`, `tech-debt`, `mod:kursy` · Źródło: code review `docs/module-playbook` (D-108)
- Opis:
  1. Narzędzia weryfikacji są pod moduł 1: `scripts/content/scenes/odprawa.test.ts` bierze wszystkie `scenes/examples/*.json` i porównuje
     je z grafikami `wyludzone-haslo` (`toHaveLength(28)`), harness `apps/web/src/app/dev/player-harness/page.dev.tsx` ma
     `MODULE_SLUG = 'wyludzone-haslo'`, a `scripts/e2e-module-01.mjs` przechodzi tylko moduł 1. Uogólnić: źródła scen w
     `scenes/examples/<slug>/`, slug w harnessie i layout-check, e2e per moduł.
  2. `steps[].caller.avatar` (BRIEFING, krok `call`) nie jest w `ASSET_PATHS` (`scripts/content/src/assets.ts`) - avatar dzwoniącego nie
     zostałby opublikowany.
  3. Brak zapisu sprawdzenia fikcyjnych nazw modułu 1 („Bank Wektor”, `bankwektor.pl`, `bankwektor-weryfikacja.pl`) - wynik i data do
     `SCENARIUSZ.md`.
  4. Nazwa okienka easter egga „GTA6_PL.exe” (D-100) nawiązuje do cudzej marki - decyzja właściciela: zostaje czy zmiana nazwy.
- Akceptacja: (1) drugi moduł przechodzi layout-check i e2e; (2) pole w `ASSET_PATHS` z testem; (3) zapis w scenariuszu; (4) decyzja.
- **Status: zrobione** (V, `chore/pre-module-2`): (1) źródła scen w `scenes/examples/<slug>/` (i `achievements/`), test scen per cel z
  kontrolą „grafika bez źródła”, harness `?module=<slug>` (zasoby `/dev/module-assets/<slug>/…`), layout-check `LAYOUT_CHECK_MODULE` (sekcja
  `module`), e2e smoke `scripts/e2e-module.mjs <slug>`; (2) `steps[].caller.avatar` w `ASSET_PATHS` z testem; (3) rejestr nazw fikcyjnych w
  `MODULE-PLAYBOOK.md` (rozdział 8) - status domen `.pl` do sprawdzenia przez właściciela (dns.pl); (4) „GTA6_PL.exe” zostaje (D-100).

### B-129 Nagrania ze `spokenText` (D-109): napisy i zgodność napisu z mową
- Etykiety: `P3`, `ux`, `mod:kursy` · Źródło: code review `fix/tts-numbers` (D-109)
- Opis:
  1. Narracja ze `spokenText` nie dostaje `cues` z TTS (potok celowo ich nie liczy - wyświetlałyby słowny zapis zamiast „8:47”);
     odtwarzacz dzieli napisy proporcjonalnie do długości zdań, więc długie ostatnie zdanie może się rozjechać z mową. Pomysł: cues z
     `spokenText` przemapowane na zdania z `text` (ta sama liczba zdań).
  2. `odprawa` krok 1 (moduł 1): napis „Mamy zgłoszenie…” różni się od mowy „Detektywie, mamy zgłoszenie…” - różnica sprzed D-109 (poza
     zakresem W: „nie zmieniaj treści poza spokenText”).
- Akceptacja: (1) cues dla narracji ze `spokenText` z testem potoku; (2) decyzja właściciela - wyrównać napis czy zostawić.

### B-130 Osiągnięcia (D-111): odłożone uwagi z review
- Etykiety: `P3`, `ux`, `mod:kursy` · Źródło: code review i security review `feat/achievements` (X, część 2)
- Opis:
  1. Outro easter egga pokazuje „Nowe osiągnięcie” na podstawie notatnika bieżącego podejścia - po restarcie kursu także dla osiągnięcia
     zdobytego wcześniej (klient nie zna zdobytych osiągnięć; serwer przyznaje je dopiero przy zapisie bloku, po outro).
  2. Rewers karty osiągnięcia (przewijany przy długim tekście) jest w przycisku i `aria-hidden` - czytnik dostaje treść z `aria-live`,
     ale osoba z klawiaturą nie przewinie dłuższego tekstu na wąskim ekranie (dzisiejsze teksty się mieszczą - layout-check).
  3. `gamification.e2e-spec.ts` dokłada do kursu `wyludzone-haslo` wersję testową, jeśli kurs już jest w bazie (lokalnie); sprzątana w
     `afterAll`, ale przerwany test ją zostawi. Test izolacji A/B osiągnięć nie przechodzi lokalnie (superuser omija RLS, B-085) - tylko CI.
  4. Teoretyczne zakleszczenie (40P01): użytkownik bez przyznania wstecznego kończy kurs dokładnie w chwili ładowania profilu w innej
     karcie - oba ruszają `user_badges` i `users` w innej kolejności; Postgres przerwie jedno, odświeżenie naprawia (idempotentnie).
  5. (D-112, review) Dymek z nazwą przypiętej miniatury (`PinnedBadges`, `role="tooltip"`) nie jest powiązany `aria-describedby` (nazwa i
     tak jest w `aria-label`); miniatury mają 24 × 24 px z decyzji właściciela (WCAG 2.5.8 spełnione, mniej niż 44 px). Brak e2e na
     prawdziwym Postgresie dla pozycji „Ty” spoza dziesiątki (11+ użytkowników) - dziś test jednostkowy kształtu zapytania.
- Akceptacja: (1) /start (albo odpowiedź zapisu) mówi, czy osiągnięcie easter egga jest już zdobyte, outro bez „Nowe” w takim przypadku;
  (2) przewijanie rewersu klawiaturą (np. osobny, fokusowalny region po odwróceniu); (3) test na własnym kursie albo rollback wersji.

### B-131 Odsłuch nagrania (D-115): „spamowanie” flag podbija wynik - ZROBIONE (opcja a, D-115)
- Rozstrzygnięcie właściciela 2026-09-29: każde tapnięcie, które nie trafia nowej flagi, jest fałszywe, poza podwójnym stuknięciem w ciągu
  1500 ms od trafienia; kara bez zmian. `apps/api/src/courses/scoring/recording.ts`, testy z przykładami właściciela.
- Etykiety: `P2`, `product`, `mod:kursy` · Źródło: security review 1b (uwaga do rozważenia)
- Opis: powtórne tapnięcie w już trafioną flagę nie jest fałszywe (reguła właściciela z 2026-09-29), a okna mają +1500 ms. Przy wielu
  flagach (moduł 2: ok. 8 z ok. 12 kwestii) równomierne tapanie co kilka sekund daje ok. 0,6-0,7 pkt bez rozpoznania manipulacji - to
  wiarygodność wyniku w raportach dla klienta, nie wyciek ani izolacja.
- Opcje: (a) powtórne tapnięcie w trafioną flagę później niż N ms po pierwszym = fałszywe; (b) limit tapnięć, np. 2 × liczba kwestii;
  (c) kara za tapnięcia ponad liczbę flag; (d) bez zmian.
- Akceptacja: decyzja właściciela; zmiana w `apps/api/src/courses/scoring/recording.ts` z testem i wpisem w D-115.

### B-132 Odsłuch nagrania (D-115): drobne uwagi z code review - ZROBIONE (D-131)
- Etykiety: `P3`, `a11y`, `mod:kursy` · Źródło: code review 1b
- Opis: (1) skróty Spacja/strzałki/F działają przy fokusie w bloku, a nic go tam nie ustawia po wejściu (wskazówka „F - czerwona flaga”
  bez kliknięcia w blok nic nie robi); (2) zakładki Odsłuch/Transkrypcja bez `tabpanel`/`aria-controls`; (3) brak testu CoursePlayer, że
  narracja w pasku idzie za znacznikiem omówienia (STEPPED_TYPES) i że „Pomiń odprawę” nie pojawia się przy omówieniu.
- Akceptacja: fokus na suwaku przy wejściu w tryb odsłuchu (bez kradzieży fokusu z nagłówka bloku - D-076) albo wskazówka „kliknij falę”;
  `tabpanel`; test CoursePlayer.

### B-133 e2e /start i /progress na module v6 (omówienie wstrzymane do dotarcia, D-115)
- Etykiety: `P2`, `test`, `mod:kursy` · Źródło: code review 1b (runda 2)
- Opis: wstrzymywanie znaczników omówienia w /start i `revealedBlock` w /progress mają testy jednostkowe (`client-view.gating.spec.ts`,
  `CoursePlayer.replay.test.tsx`), ale `course-engine.e2e-spec.ts` działa na module v5 (`fullModule()`, reguła 9 - twarde indeksy bloków).
- Akceptacja: osobny e2e na `fullModuleV6()` (własny kurs): /start przy nagraniu bez znaczników, odpowiedź nagrania, /progress z
  `revealedBlock`, /start po dotarciu z pełnym blokiem, izolacja A/B.

### B-135 Przesłuchanie: nagrana kwestia po podważeniu (D-118) - ZROBIONE (D-149, D-150)
- Etykiety: `P3`, `content`, `security`, `mod:kursy` · Źródło: faza 1c modułu 2
- Opis: `challengeLine` (kwestia po trafionym podważeniu) jest polem secret, a potok treści nie nagrywa pól secret (nagrania trafiają do
  publicznego magazynu pod nazwą ze skrótu treści) - dziś kwestia po podważeniu jest tylko tekstem, bez głosu postaci.
- Akceptacja: decyzja właściciela - np. nagrania sekretnych kwestii w osobnym, niepublicznym prefiksie serwowanym przez API po trafieniu,
  albo zgoda na nieodgadywalną nazwę w publicznym magazynie; potem ścieżka w potoku i test.
- Decyzja właściciela (2026-10-21, doprecyzowana 2026-10-22): nieodgadywalna nazwa w publicznym magazynie - losowa (128 bitów) raz
  wygenerowana i trzymana w `audio.lock.json` (bez nowego sekretu), URL z API dopiero po trafieniu. Odtwarzacz nie grał dotąd ŻADNEJ
  kwestii przesłuchania (nagrania były w treści) - zakres: głos całego przesłuchania. Część a (D-149, gałąź `feat/135a-glos-przesluchania`):
  głos kwestii przy włączonym Lektorze - zrobione (PR #140). Część b (D-150, gałąź `feat/135b-nagranie-podwazenia`): nagranie
  `challengeLine` pod losową nazwą (bez sidecara, poza manifestem), URL w odpowiedzi /challenge, w podglądzie w trakcie bloku i w wyniku -
  zrobione. Status: zrobione.

### B-136 OSINT w odtwarzaczu (D-121): drobne uwagi z code review - ZROBIONE (D-131; pkt 4 - bez zmian, decyzja w D-131)
- Etykiety: `P3`, `a11y`, `tech-debt`, `mod:kursy` · Źródło: code review 1d-2
- Opis: (1) nakładka nagrania ma `aria-modal`, ale pasek odtwarzacza („Dalej”, notatnik) działa dalej z myszy - jak w przesłuchaniu
  (InterrogationBlock); (2) w widoku wyniku obszary są `disabled` (poza kolejnością Tab), a lista pod stroną wymienia tylko przeoczone i
  pułapki - trafione tylko liczbą w podsumowaniu; (3) ~~lista typów bloków „tablicowych” powtarza się w `CoursePlayer.tsx` (`boardFeedback`) i
  `ReviewBlock.tsx` (`isBoard`)~~ - zrobione w D-123 (`BOARD_TYPES`); (4) krótka transkrypcja mieszcząca się bez przewijania liczy się jako doczytana od razu po otwarciu
  (bramka UX, D-120) - sprawdzić przy docelowej treści webinaru (faza 1g).
- Akceptacja: `inert` paska przy otwartej nakładce (wspólnie dla OSINT i przesłuchania); `aria-disabled` albo pełna lista obszarów w wyniku;
  wspólna stała typów tablicowych; decyzja przy treści 1g.

### B-137 Rozmowa na żywo: brak ponowienia przy odrzuconym zapisie (D-124) - ZROBIONE (D-131, „Zadzwoń ponownie”)
- Etykiety: `P3`, `a11y`, `mod:kursy` · Źródło: code review D-124 (runda 2)
- Opis: gdy odczyt `/users/me/preferences` w `page.tsx` się nie uda (5xx, sieć), a konto ma „Bez limitów czasu”, odtwarzacz pokazuje
  przełącznik z limitem; gracz, który przemilczy odpowiedź, dostaje przy zapisie 400 (serwer stosuje ustawienie konta) i nie może ponowić
  rozmowy bez odświeżenia strony. Rzadkie (awaria odczytu preferencji), ale trafia w osoby z ustawieniem dostępności.
- Akceptacja: przy błędzie zapisu LIVE_CALL przycisk „Zadzwoń ponownie” (powrót do ekranu przed połączeniem z czystą ścieżką) albo tryb
  bez limitu, gdy preferencji nie udało się odczytać; test.

### B-138 Moduł 2: grafiki z paczki 2 bez pola w treści (D-125)
- Etykiety: `P3`, `ux`, `mod:kursy`, `mod:content` · Źródło: faza 1g, README paczki 2 grafika
- Opis: grafik dostarczył tła, których bloki nie mają gdzie użyć: `nagranie-tlo(-pion)` (sala odsłuchu za blokiem CALL_RECORDING),
  `omowienie-tlo(-pion)` (tło ANNOTATED_REPLAY na transkrypcji), `konsola-admina(-pion)` (okno konsoli w przesłuchaniu - dziś konsola
  rysowana przez odtwarzacz) i `rozmowa-na-zywo` (ekran połączenia LIVE_CALL - dziś ciemny ekran odtwarzacza). Pliki leżą w
  `packages/content/modules/glos-z-helpdesku/assets/scenes` ze źródłami w `scripts/content/scenes/examples/glos-z-helpdesku/`, bez
  publikacji (potok publikuje tylko zasoby wskazane w treści).
- Akceptacja: decyzja właściciela, które tła wchodzą do odtwarzacza (pole `image`/`imagePortrait` w schemacie bloku, klasyfikacja
  `client`, layout-check), albo usunięcie nieużytych plików i ich źródeł.
- Decyzja właściciela (2026-10-21): wszystkie wchodzą do odtwarzacza.
- Status: zrobione - część a (D-147, PR #138) tła odsłuchu i omówienia; część b (D-148, gałąź `feat/138b-konsola-rozmowa`): konsola w HTML
  w wyglądzie grafiki (grafika usunięta), ekran połączenia - ramka telefonu z HTML w slotach (decyzje właściciela 2026-10-21). Opis
  części b sprzed decyzji: okno konsoli
  (`konsola-admina(-pion)`, sloty `slot-tytul`, `slot-dokument`) w INTERROGATION i ekran połączenia (`rozmowa-na-zywo`, sloty
  `slot-caller`, `slot-status`, `slot-choices`, `odrzuc`, `odbierz`) w LIVE_CALL - HTML w slotach grafiki, położenie slotów w treści.
  Na wersję EN modułu 2: notatnik w `nagranie-tlo(-pion)` ma odręczny PL („9:02 — 9:41”, „„Paweł z IT”?”, „flagi!”) - wariant `{ pl, en }`.

### B-139 layout-check: sporadyczny błąd ładowania obrazu (m1) na `next dev` - ZROBIONE (artefakt testu, m1/n4 czekają na `decode()`)
- Etykiety: `P3`, `test`, `mod:web` · Źródło: faza 1g (D-125)
- Diagnoza (2026-09-30, sonda na Playwright w layout-checku: każde żądanie obrazu - status, nagłówki, czas, błędy sieci): sekcja `module`
  10 przebiegów pojedynczo - 0 błędów (340 żądań, p95 85 ms); 3 równoległe przebiegi × 3 - 5 fałszywych m1, a dla zgłoszonych obrazów 0
  błędów sieci i 0 odpowiedzi ≠ 200 (w 4 przypadkach żądanie jeszcze nie wyszło, w 1 obraz załadował się wcześniej ze statusem 200). Obrazy
  idą z lokalnej trasy `/dev/module-assets`, nie z R2. Wniosek: artefakt testu - wyścig z odtwarzaczem: część grafik montuje się albo
  zmienia `src` dopiero po pomiarze kontenera (orientacja: OSINT, omówienie na grafice, warianty pionowe), a jednorazowy odczyt łapał obraz
  przed żądaniem albo w trakcie podmiany. Hipoteza z opisu niżej (przerwane żądanie) obalona - żadne żądanie zgłoszonego obrazu nie padło.
- Rozwiązanie: `brokenModuleImages` w `scripts/layout-check.mjs` - m1 i n4 dekodują (`img.decode()`, limit 30 s) obrazy modułu w pętli, aż
  zbiór się ustabilizuje (400 ms bez nowych obrazów; nowe i podmienione obrazy w kolejnych rundach; odrzucenie przy zmianie `src` to podmiana, nie błąd); n4 czeka też
  na zamontowanie grafiki. Błąd to nieudane dekodowanie, brak wymiarów albo przekroczony limit, z opisem (błąd, `complete`, Resource
  Timing: status, czas). Po poprawce: obciążenie 3×3 - 7/9, 0 fałszywych m1 (2 nieudane
  przez środowisko: start `next dev`, 404 przy wspólnym `.next`); 5 kolejnych pojedynczych przebiegów OK (warunek akceptacji spełniony);
  pełny layout-check 448/448. Kontrole: obraz 404 i obraz 404 zamontowany po 300 ms zgłoszone ze statusem 404,
  podmiana `src` w trakcie ładowania bez fałszywego alarmu. Odtwarzacz bez zmian. Uwaga: kilka `next dev` naraz na wspólnym
  `apps/web/.next` (i pierwszy przebieg po nich, gdy `.next` się przebudowuje) daje prawdziwe 404 / status 0 z trasy deweloperskiej - m1
  zgłasza je teraz ze statusem; to artefakt środowiska, layout-check uruchamiaj pojedynczo.
- Opis: sekcja `module` (`LAYOUT_CHECK_MODULE=glos-z-helpdesku`) w 2 z 4 przebiegów zgłosiła m1 „obrazy modułu nie załadowane” na
  losowym viewporcie (390x844, 360x800) i dla różnych plików, które w pozostałych przebiegach ładują się poprawnie; wcześniej ta sama klasa
  błędów w n4/r1 (fazy 1c-1e). Pierwotna hipoteza: przerwane żądanie do `/dev/module-assets` pod obciążeniem `next dev` na Windows.
- Akceptacja: ponowienie ładowania obrazu (np. jedno przeładowanie strony przed zgłoszeniem m1) albo przyczyna w trasie deweloperskiej;
  sekcja stabilna w 5 kolejnych przebiegach.

### B-140 Skrypty e2e modułów: blokada uruchomienia na nielokalnej bazie - ZROBIONE (D-126)
- Etykiety: `P1`, `security`, `test` · Źródło: security review fazy 1g (D-125); priorytet podniesiony decyzją właściciela (2026-09-30)
- Rozwiązanie: `scripts/lib/local-db-guard.mjs` - `e2e-module.mjs`, `e2e-module-01.mjs`, `e2e-module-02.mjs`, `e2e-registration.mjs`,
  `screenshot-module.mjs` i `layout-check.mjs` na samym początku sprawdzają `DATABASE_URL` i `DATABASE_URL_APP` (rola API): dozwolone hosty
  to `localhost`, `127.0.0.1`, `::1` i `ci-pg` (replika CI); inny host, adres niejednoznaczny albo brak którejkolwiek zmiennej w środowisku
  (poza layout-checkiem, który bazy nie używa) = odmowa z komunikatem (nazwa zmiennej i host, bez adresu). Bez flagi „wymuś” - inaczej niż
  w pierwotnej akceptacji niżej. Test: `scripts/content/src/local-db-guard.test.ts` (krok CI „Testy scripts/content”). Reszta: B-141.
- Opis (pierwotny): `scripts/e2e-module-01.mjs`, `e2e-module-02.mjs` i `e2e-module.mjs` biorą `DATABASE_URL` z `.env`, tworzą organizację,
  użytkownika i (czasem) kurs, a potem je usuwają. Nic nie chroni przed uruchomieniem na bazie innej niż lokalna.
- Akceptacja (pierwotna): skrypty odmawiają startu, gdy host `DATABASE_URL` nie jest lokalny (localhost/127.0.0.1/kontener), chyba że jawna
  zmienna (np. `E2E_ALLOW_REMOTE_DB=1`); test pomocnika.

### B-141 Domknięcia po D-126: Redis i e2e API poza blokadą, marka na stronie lądowania symulacji, świeżość PNG og - pkt 1-3 ZROBIONE (D-127)
- Etykiety: `P2`, `security`, `test`, `mod:phishing` · Źródło: code review i security review D-126
- Zrobione (D-127, decyzje właściciela 2026-09-30): (1) `REDIS_URL` w blokadzie (hosty `localhost`, `127.0.0.1`, `::1`, `ci-redis`),
  wymagany w środowisku jak adresy bazy; (2) `apps/api/test/global-setup.cjs` - ta sama blokada na starcie `npm run test:e2e`; (3) `/t/*`
  z własnym layoutem: bez manifestu, ikon i koloru marki, neutralna ikona dokumentu (w adresie `data:`), neutralny tytuł,
  `noindex, nofollow`, jedna trasa na cały prefiks `/t` (bez 404 aplikacji), CSP bez adresu magazynu treści, bez `X-Powered-By` - w HTML
  i nagłówkach zero wystąpień „unfooly”, `manifest.webmanifest` i `/icon` (`scripts/check-landing-neutral.mjs` na buildzie produkcyjnym).
  **Otwarte: (4), (5) oraz nowe z review D-127:** (6) teksty lekcji („To była symulacja”, „Ćwiczenie bezpieczeństwa”) są w skrypcie
  strony `/t` ładowanym przy samym wejściu (`DEFAULT_LESSON_HTML` w `apps/web/src/lib/tracking.ts`, `LandingClient.tsx`) - skaner
  analizujący JS je znajdzie; propozycja: usunąć kopię kliencką (BFF i tak zwraca lekcję domyślną), przy błędzie sieci neutralny
  komunikat; (7) `scripts/check-landing-neutral.mjs` uruchamiany ręcznie - do CI razem z B-101; (8) `.env.test.example` bez `REDIS_URL`
  (blokada go wymaga; plik env jest chroniony przed safe-merge - zmiana dla człowieka); (9) `redis://[::1]:…` przechodzi blokadę, ale API
  podaje ioredis host z nawiasami (`apps/api/src/jobs/redis-connection.ts`) i się nie połączy; (10) `jest` wywołany z innym configiem niż
  `test/jest-e2e.json` (np. `--rootDir . --testRegex`) omija `globalSetup` - wymaga celowego działania; (11) adresy spoza dokładnego
  prefiksu `/t` (np. `/T/<token>`, `/%74/<token>`, każdy inny nieistniejący adres) dają zwykłą stronę 404 aplikacji z nazwą serwisu -
  na hoście lądowania blokuje je reguła WAF (tylko `/t/*`); ewentualnie neutralna strona 404 dla hosta lądowania (decyzja właściciela).
- Opis: (1) blokada B-140 nie obejmuje `REDIS_URL` - API startowane przez skrypty e2e (zadania w tle wyłączone) pisałoby klucze limitera
  i cache do nielokalnego Redisa; (2) `npm run test:e2e --workspace=apps/api` tworzy i kasuje organizacje bez tej blokady (brak
  `globalSetup` w `apps/api/test/jest-e2e.json`); (3) strona lądowania symulacji `/t/[token]` nie ma już opisu ani karty podglądu serwisu
  (D-126), ale nadal dostaje `<link rel="manifest">` (nazwa i opis Unfooly) i ikony serwisu - skaner albo uważny odbiorca rozpozna markę;
  (4) `apps/web/public/og/og-unfooly.png` powstaje ręcznie z SVG (`scripts/render-og-image.mjs`) - test sprawdza wymiary i rozmiar, nie
  świeżość względem SVG; (5) tunel do zdalnej bazy wystawiony na `localhost` jest dla blokady nie do odróżnienia (ryzyko resztkowe).
- Akceptacja: (1) `REDIS_URL` pod tą samą listą hostów (+ `ci-redis`) albo jawna decyzja, że nie; (2) `globalSetup` z tą samą blokadą
  dla e2e API; (3) decyzja właściciela: manifest i ikony neutralne albo pominięte na `/t/*`; (4) skrót SVG zapisany obok PNG i test
  zgodności albo render w CI; (5) opcjonalnie warunek na nazwę bazy testowej.

### B-143 Domknięcia po D-130: „Następna sprawa” z katalogu, drobne tablicy i raportu
- Etykiety: `P3`, `ux`, `mod:kursy` · Źródło: code review D-130
- Opis: (1) „Następna sprawa” bierze pod uwagę tylko przypisane kursy - kurs z katalogu do samodzielnego przypisania (D-065) nie jest
  proponowany (zostaje „wkrótce”); (2) na szerokim ekranie przy przewijanej tablicy śledczej nagłówek tacki (`u(12)`) i wiersz wyniku
  (`u(14)`) mają przy minimalnej skali ok. 11 i 13 px (cel 14 px dotyczył kart).
- Akceptacja: (1) gdy brak nieukończonych przypisań, a katalog ma kurs do przypisania - link do niego; (2) według uznania.

### B-142 Domknięcia po D-128: blokada przypisania przy restarcie, limit per IP na trasach kursu, kolejność kontroli w BFF
- Etykiety: `P2`, `security`, `mod:kursy` · Źródło: code review i security review D-128 (wzorce istniejące na `main`, nie regresja D-128)
- Opis: (1) `lockOwnAssignment` blokuje wiersz aktywnego przypisania, a `findOwnAssignment` szuka go od nowa: żądanie czekające na
  blokadę trzymaną przez `/restart` po jego zatwierdzeniu nie blokuje niczego (stary wiersz zarchiwizowany, nowy poza migawką polecenia)
  i pracuje na nowym przypisaniu bez blokady - dla `/attempt` i `/challenge` teoretycznie dwa równoległe żądania mogą ominąć „jedną
  próbę”; (2) zapisy postępu w `attemptBlock`, `challengeBlock` i `submitBlockProgress` idą przez `update({ where: { id } })` - sam RLS,
  bez filtra `organizationId` w zapytaniu (`exploreBlock` ma już `updateMany` z warunkiem); (3) `@Throttle` na trasie nadpisuje też
  limit globalnego `ProxyAwareThrottlerGuard`, więc limity „na użytkownika” (`/explore` 120/min, `/attempt` i `/challenge` 30/min,
  `/progress` domyślny) są jednocześnie limitami na adres IP - biuro za jednym adresem je dzieli (429 na `/explore` odtwarzacz pomija,
  więc stan częściowy sceny po cichu się nie zapisze); (4) trasy BFF z ciałem (`explore`, `challenge` i podobne) parsują JSON przed
  kontrolą pochodzenia żądania i sesji w `proxyAuthenticated`; (5) stan częściowy sceny oczekujący w kolejce nie wychodzi przy twardym
  zamknięciu karty w trakcie poprzedniego żądania (`pagehide` + `keepalive`); (6) `e2e-module-01` bez kroku „wyjście w połowie sceny i
  powrót” (jest w `e2e-module-02`, w API e2e i w testach odtwarzacza).
- Akceptacja: (1) `lockOwnAssignment` zwraca `id` zablokowanego wiersza, a dalsze odczyty idą po tym `id` (brak wiersza = 404 albo
  ponowienie), test równoległego restartu i próby; (2) `updateMany` z `organizationId`/`userId`/`currentBlockIndex` w trzech pozostałych
  zapisach; (3) osobny, wyższy limit per IP dla tras z limitem per użytkownik (albo decyzja, że zostaje) i ewentualnie łączenie zapisów
  częściowych (opóźnienie 300-500 ms); (4) najpierw kontrola pochodzenia i ciasteczka, potem parsowanie - wspólnie dla wszystkich tras;
  (5), (6) według uznania.
- Uzupełnienie (D-132, security i code review 3a): pkt (3) dotyczy też `/check` (tryb prosty, 120/min) - tu 429 zatrzymuje grę (każda karta
  SWIPE_SORT i każdy wybór wymaga `/check`), więc przy szkoleniu grupowym za jednym adresem to realne ryzyko, nie tylko cichy zapis częściowy.
  Przy okazji: test e2e, że organizacja PENDING dostaje 403 na `/check` (dziś zapewnia to globalny guard, bez testu regresji).

### B-144 Domknięcia po D-131: warstwy overlay-stack per instancja, strzałki w zakładkach odsłuchu
- Etykiety: `P3`, `a11y`, `tech-debt`, `mod:kursy` · Źródło: code review D-131 (stan sprzed zmian, nie regresja D-131)
- Opis: (1) rejestr overlay-stack ma jeden wpis na NAZWĘ warstwy, a CoursePlayer trzyma ukryty blok bieżący zamontowany przy „Wstecz” - dwa
  zamontowane bloki z tą samą warstwą (np. dwa przesłuchania modułu 2, `blockModal`) nadpisują sobie stan: ukryty blok z `isOpen=false` zdejmuje
  ze stosu warstwę otwartą w drugim, a jego odmontowanie kasuje cudzy wpis; (2) zakładki Odsłuch/Transkrypcja (CALL_RECORDING) bez obsługi
  strzałek z wzorca ARIA tablist; (3) brak testu, że prawdziwe InterrogationBlock/OsintBlock w PlayerStage robią paski `inert` (mechanizm
  pokrywa zaślepka w `PlayerStage.test.tsx`).
- Akceptacja: (1) klucz warstwy per instancja (np. `useId`) z zachowaniem LIFO i testem dwóch instancji; (2) strzałki ←/→ przełączają
  zakładkę (z ominięciem nieaktywnej); (3) jeden test integracyjny.

### B-145 Język szkoleń poza odtwarzaczem: katalog, lekcja symulacji, interfejs (D-133)
- Etykiety: `P3`, `i18n`, `mod:kursy`, `mod:phishing` · Źródło: i18n-1 (D-133), świadomie poza zakresem
- Opis: (1) kolumny katalogu `courses.title/subtitle/objectives` są tylko po polsku (import zapisuje PL) - biblioteka i „Moje kursy” pokazują
  polskie tytuły także graczowi EN; plakietka „Available in Polish only” jest tylko w odtwarzaczu; (2) lekcja „To była symulacja” na stronie
  `/t` (`lessonHtml` kampanii i `DEFAULT_LESSON_HTML`) jest jednojęzyczna (PL), choć strona wokół jest w języku przeglądarki; (3) interfejs
  aplikacji (przyciski odtwarzacza, ustawienia, komunikaty) jest po polsku - decyzja dotyczy treści szkoleń. Z security review i18n-1:
  (4) język liczony przy każdym żądaniu - API nie blokuje zmiany języka w połowie kursu dwujęzycznego (przełącznik ukrywa tylko UI); np.
  `/attempt` z innym Accept-Language sprawdzi odpowiedź według listy innego języka (bez obejścia limitu prób ani wycieku) - rozważyć
  przypięcie języka do przypisania przy pierwszym `/start`; (5) `/t/*` różni się wg Accept-Language bez `Vary` (dziś `no-store`, bez CDN) -
  przy CDN dodać `Vary: Accept-Language` albo wyłączyć `/t` z cache.
- Akceptacja: decyzja właściciela - (1) tytuły z `course_versions.title` w języku gracza i plakietka na karcie kursu; (2) lekcja per język
  szablonu/kampanii; (3) czy i kiedy tłumaczyć interfejs (CLAUDE.md: bez pełnego frameworka i18n w MVP).

### B-191 Test katalogu: każda tabela z `organizationId` ma RLS z FORCE i polityki
- Etykiety: `P3`, `security`, `tech-debt` · Źródło: security review D-229 (historia wskaźnika ryzyka).
- Opis: RLS nowych tabel pilnuje dziś tylko przegląd migracji. Test e2e mógłby odczytać `pg_class.relrowsecurity/relforcerowsecurity` i
  `pg_policies` dla każdej tabeli z kolumną `organizationId` (poza świadomymi wyjątkami, np. `organizations`) i wywalić CI, gdy nowa tabela
  nie ma FORCE albo którejś z polityk SELECT/INSERT/UPDATE/DELETE.
- Akceptacja: test w `apps/api/test`, lista wyjątków w kodzie z uzasadnieniem.

### B-192 Przypisania kursów (D-232): odłożone
- Etykiety: `P2`, `feature`, `mod:kursy` · Źródło: D-232 (przypisywanie kursów przez administratora).
- Opis: (1) ponowne przypisanie UKOŃCZONEGO kursu (coroczne odświeżenie) - dziś ukończone jest pomijane; potrzebny restart przypisania
  z inicjatywy admina (archiwizacja jak D-069) i decyzja, co z wynikiem; (2) DEPARTMENT_MANAGER przypisujący swojemu działowi (jak lista
  pracowników - brak zawężenia po dziale); (3) przypisanie nowej osobie dołączającej do działu „automatycznie” (reguła działu albo ścieżka);
  (4) listy osób i podsumowanie bez paginacji (limit 5000 wierszy) - przy dużych organizacjach paginacja/wyszukiwanie; (5) „Rozpocznij
  od nowa” (D-069) przepisuje `dueDate` i `mandatory` ze starego przypisania - przy terminie w przeszłości nowe przypisanie jest od razu
  po terminie (dotąd rzadkie, z przypisaniami admina częstsze); (6) status `OVERDUE` (następny PR) musi się cofać przy wydłużeniu terminu
  (`PATCH`, zaostrzenie nie dotyczy) i przy cofnięciu przypisania; (7) lista osób z wynikami szkoleń (`GET /course-assignments`) bez
  wpisu w dzienniku wglądu - decyzja, czy wyniki szkoleń per osoba podlegają tej samej polityce co wyniki symulacji (D-230), i wpis w
  checkliście prywatności.
- Akceptacja: decyzje właściciela per punkt, testy A/B.

### B-193 Przypomnienia o terminach (D-233): odłożone
- Etykiety: `P3`, `feature`, `mod:kursy` · Źródło: D-233.
- Opis: (1) retencja `assignment_reminders` (dziś usuwane tylko kaskadą z przypisaniem) - np. sprzątanie wpisów starszych niż rok;
  (2) mail zbiorczy, gdy pracownik ma kilka kursów w tym samym oknie (dziś mail na kurs); (3) mail „masz nowe szkolenie” w chwili
  przypisania (dziś pierwszy mail przychodzi najwcześniej 7 dni przed terminem, a przypisanie bez terminu nie wysyła nic);
  (4) przypomnienia dla kierownika/administratora o zaległościach zespołu; (5) przepustowość: 500 maili na organizację i bieg × 10 biegów
  w godzinach 8-18 = ok. 5000 maili „jutro” na dzień - przy większej liczbie terminów jednego dnia reszta nie dostanie `DUE_TOMORROW`
  (okno to jeden dzień kalendarzowy); (6) treść maila zawsze po polsku (tytuły kursów w katalogu są PL - B-189).
- Akceptacja: decyzje właściciela, test z zamrożonym zegarem.

### B-195 Certyfikaty (D-234): odłożone
- Etykiety: `P3`, `feature`, `mod:kursy` · Źródło: D-234.
- Opis: (1) kod QR z adresem weryfikacji na PDF (dziś adres tekstem); (2) unieważnienie certyfikatu przez administratora (dziś certyfikat
  znika tylko z kontem pracownika); (3) certyfikat po angielsku dla gracza EN (dziś PDF i strona weryfikacji po polsku); (4) zbiorcze
  pobranie certyfikatów działu/kursu przez administratora (ZIP) i kolumna w raporcie zgodności; (5) pełna nazwa prawna firmy z
  `organization_billing_details` zamiast nazwy wyświetlanej; (6) limit 30/min na weryfikację liczony na adres - przy WAF dodać limit na
  brzegu - bez zaufanego proxy (`isProxyTrusted`) strona web woła API ze swojego adresu i limit jest wspólny dla wszystkich odwiedzających;
  (7) imię i nazwisko z konta w chwili wystawienia - pracownik bez nazwiska dostaje komunikat (409), a uzupełnia je administrator;
  (8) adres weryfikacji z `FRONTEND_URL` (domyślnie localhost jak w innych mailach) - walidacja zmiennej przy starcie produkcji, bo adres
  trafia na wydrukowane PDF-y; (9) DPIA: certyfikat (i publiczną stronę) może wystawić administrator bez działania pracownika, a kod
  weryfikacji jest w ścieżce URL - trafia do logów dostępowych (Cloudflare/Caddy/Next), retencja logów do uwzględnienia.
  Po D-236 (certyfikat za całą ścieżkę): (10) lista osób ścieżki w panelu bez stronicowania (do 5000 osób w jednej odpowiedzi);
  (11) zapisy osób usuniętej ścieżki widzi tylko pracownik - administrator nie ma ich listy (ścieżka zniknęła z panelu); (12) powiadomienie
  mailem „certyfikat ścieżki gotowy” i „certyfikat stracił ważność”.
- Akceptacja: decyzje właściciela, testy A/B.

### B-196 Ścieżki szkoleń (D-235): odłożone
- Etykiety: `P3`, `feature`, `mod:kursy` · Źródło: D-235.
- Opis: (1) automatyczne przypisanie ścieżki nowej osobie w dziale (reguła „dział → ścieżka”, onboarding bez klikania); (2) wariant „po
  kolei” (odblokowanie następnego kursu po ukończeniu poprzedniego) - dziś wszystkie naraz; (3) ~~postęp ścieżki w panelu i widok ścieżki u
  pracownika~~ - zrobione w D-236 (zapis ścieżki osoby, „Osoby i certyfikaty”, „Twoje ścieżki szkoleń”); (4) gotowe ścieżki od Unfooly (szablony globalne, np. „Onboarding”, „Odświeżenie roczne”);
  (5) przypisanie ścieżki tworzy przypisania bez śladu, z której ścieżki pochodzą (kolumna `learningPathId` w przypisaniu, jeśli (3));
  (6) pula połączeń między organizacjami: blokada D-235 daje najwyżej jedno ciężkie przypisanie NA organizację, ale 10 organizacji naraz
  (pula `connection_limit=10`) nadal może ją zająć - globalny limit równoległych przypisań (np. 3 sloty `pg_try_advisory_xact_lock`) i pomiar
  czasu 20 × 5000 na stagingu, potem niższy timeout transakcji; (7) `hashtext` w kluczach blokad doradczych jest 32-bitowy i dzielony z innymi
  przestrzeniami (`user-import:`, `seats:`) - kolizja daje najwyżej fałszywe 409; ewentualnie wariant `(int4, int4)` z numerem przestrzeni.
- Akceptacja: decyzje właściciela, testy A/B.

### B-197 Dashboard - podsumowanie (D-238): odłożone z review
- Etykiety: `P3`, `privacy`, `performance`, `mod:panel` · Źródło: security review i code review PR dashboardu etap A2.
- Opis: (1) najtrudniejsze pytanie od 5 odpowiedzi - przy 5-9 odpowiedziach jedna nowa odpowiedź zmienia % o 10-17 pp, więc mimo
  zaokrąglenia do 10% admin, który wie, kto właśnie ukończył kurs, może wnioskować o jej poprawności (ryzyko niskie: jedno pytanie, jeden
  blok); rozważyć próg 10-20 odpowiedzi; (2) okna przesuwne z dokładnością do milisekundy - zaokrąglić `now` do pełnej doby/godziny dla
  okien phishingu (różnicowanie po granicy okna; realnie wymaga znajomości indywidualnych `sentAt`); (3) mediana czasu do zgłoszenia przy
  dokładnie 3 zgłoszeniach to czas jednej, anonimowej osoby - rozważyć próg 5; (4) indeks `(organizationId, updatedAt)` na
  `course_assignments` (zapytanie o odpowiedzi sortuje w pamięci; wymaga migracji); (5) ciche obcięcie do 100 tys. odbiorców / 20 tys.
  przypisań z postępem - log bez danych osobowych albo flaga w odpowiedzi; (6) drugi test A/B, w którym organizacja B ma własny kurs;
  (7) `phishingRates` liczy po `sentAt`, a wyniki kampanii (`isDelivered`) liczą też zdarzenia bez `sentAt` - drobna rozbieżność;
  (8) mediana czasu modułu ma podobne (słabsze niż średnia) ryzyko różnicowe co usunięty średni wynik - czas to mniej wrażliwa informacja,
  do potwierdzenia przez właściciela albo usunięcia.
- Akceptacja: decyzje właściciela (1, 3, 8), testy.

### B-198 Dashboard B1 (D-239): odłożone z security review
- Etykiety: `P2`, `privacy`, `security`, `mod:phishing`, `mod:panel` · Źródło: security review PR dashboardu etap B1.
- Opis: (1) **minimalna liczba odbiorców kampanii** (np. od 3) albo opóźnienie i progi także dla KPI phishingu z D-238 - kampania do
  1 osoby to źródło wszystkich ataków różnicowych (kalendarz, licznik zgłoszeń `total`, KPI na żywo, dobijanie progu kontami admina);
  jedna zmiana zamyka cały kanał zamiast łatania kolejnych kart - wymaga decyzji właściciela (zmienia produkt); (2) BFF endpointów, które
  zapisują wpis w dzienniku wglądów (`/api/dashboard/risk/people`, `/api/dashboard/risk-groups/people`): sprawdzać `Sec-Fetch-Site:
  same-origin` - link z obcej strony (SameSite=Lax) może dziś wygenerować wpis w dzienniku w imieniu admina (bez wyniesienia danych);
  (3) dokumentacja w `docs/phishing-simulations.md`: różne podziały tych samych odbiorców (dzień × dział × kampania) mogą się przecinać
  poniżej progu, a wynik 0/3 albo 3/3 jest jednorodny (wszyscy albo nikt) - niezmiennik przy kolejnych kartach.
- Akceptacja: decyzja właściciela (1), test BFF (2), wpis w dokumentacji (3).

### B-199 Dashboard C1 (D-241): dziennik zmian ustawień organizacji
- Etykiety: `P2`, `privacy`, `audit`, `mod:panel` · Źródło: dashboard etap C1 (oznaczenie kierownictwa, ścieżka NIS2 dla zarządu).
- Opis: w aplikacji nie ma ogólnego dziennika zmian ustawień organizacji (jest tylko dziennik wyników osobowych
  `phishing_result_visibility_audit`, przeznaczony wyłącznie do wglądów w wyniki i przełączania flagi). Zmiany `users.isManagement` i
  `learning_paths.isBoardPath` (D-241) nie zostawiają więc śladu „kto i kiedy” - a te ustawienia wpływają na to, co widać w karcie zgodności i
  pakiecie dowodów (np. odznaczenie kogoś z kierownictwa poprawia linię „X z Y”). Do decyzji: jedna tabela `organization_settings_audit`
  (RLS z FORCE, tylko dopisywanie - REVOKE UPDATE/DELETE, aktor + kopia e-maila jak w dzienniku wyników, rodzaj zmiany, identyfikator
  obiektu, stara/nowa wartość bez danych osobowych) i podpięcie pod nią: kierownictwo, ścieżka zarządu, `selfJoinEnabled`, `leaderboardEnabled`,
  przypomnienia, strefa czasowa, trudność symulacji działów (`departments.simulationDifficulty`, D-242 - też bez śladu); widok „Historia
  zmian” w Ustawieniach; wpis w checkliście prywatności (retencja dziennika).
- Stan (D-244, dashboard C3): tabela `organization_settings_audit` **istnieje** (RLS z FORCE, tylko SELECT/INSERT dla roli aplikacji,
  rodzaj zmiany ograniczony CHECK-iem do `RISK_GROUP_REACTION`) i jest podpięta wyłącznie pod ustawienia reakcji automatycznych grup ryzyka
  (historia w oknie reakcji). Zostaje: podpięcie kierownictwa, ścieżki zarządu, `selfJoinEnabled`, `leaderboardEnabled`, przypomnień, strefy
  czasowej i trudności działów (każde = nowa wartość w CHECK `kind`, migracja), wspólny widok „Historia zmian” w Ustawieniach, decyzja o
  retencji (dziś do usunięcia organizacji).
- Akceptacja: decyzja właściciela (zakres i retencja), migracja z RLS, testy (izolacja A/B, brak UPDATE/DELETE dla roli aplikacji).
- **Zrobione w D-246** (decyzja właściciela 2026-12-02): pełny zakres z listy, retencja do usunięcia organizacji, karta „Historia zmian” w
  Ustawieniach. Do zamknięcia po merge.

### B-200 Dashboard C2 (D-242): trudność symulacji działu w szablonach kampanii
- Etykiety: `P3`, `mod:phishing`, `ux` · Źródło: dashboard etap C2 (trudność symulacji per dział - dziś tylko etykieta).
- Opis: trudność działu (Łagodna / Średnia / Trudna / Bardzo trudna) jest dziś wyłącznie podpowiedzią w kroku „Odbiorcy” kreatora kampanii;
  szablony nie mają poziomu trudności, więc kreator nie może ich filtrować ani ostrzec o niedopasowaniu (krok szablonu jest przed krokiem
  odbiorców). Do decyzji: pole trudności w szablonie (globalne - nasze, własne - organizacji), znacznik przy szablonie i podpowiedź
  „pasuje do działów: …”, ewentualnie kolejność kroków (odbiorcy przed szablonem). Kampanie i wysyłka nadal bez zmian, dopóki właściciel
  nie zdecyduje inaczej. Okno trudności: organizacje z ponad 200 zmienionymi działami zapisują się porcjami (każda porcja to osobna
  transakcja) - do przejrzenia, jeśli kiedykolwiek wystąpi. Dług techniczny z review C2: lista poziomów jest dziś zdublowana
  (`apps/api/src/users/dto/department-difficulty.dto.ts` - enum Prismy, `apps/web/src/lib/simulation-difficulty.ts`) - przenieść wspólną
  listę poziomów (kolejność, typ) do `packages/shared`, jak `Role`, i użyć jej w API, BFF i panelu.
- Akceptacja: decyzja właściciela (pole w szablonie, migracja), testy kreatora; wspólna lista poziomów w `packages/shared`.

### B-201 Dashboard C3 (D-244): prywatność reakcji automatycznych na kliknięcie
- Etykiety: `P2`, `privacy`, `mod:phishing`, `mod:panel` · Źródło: dashboard etap C3 (reakcje automatyczne grup ryzyka).
- Rozstrzygnięte w D-244 (decyzja właściciela 2026-12-02): reakcje na kliknięcia działają wyłącznie przy włączonych imiennych wynikach
  symulacji (fail-closed: API 400, job pomija, okno blokuje); mail do adminów tylko przy włączonych wynikach, liczba poniżej 3 jako „mniej niż
  3 osoby”.
- Rozstrzygnięte w D-245 (pkt 1): natychmiastowe przypisanie kursu uzupełniającego po kliknięciu (`assignFollowUpCourse`) też tylko przy
  włączonych imiennych wynikach (fail-closed, test e2e, checklista).
- Rozstrzygnięte w D-247 (pkt 2, decyzja właściciela 2026-12-03): kolumna `course_assignments.source` (kto utworzył przypisanie), kolumna
  „Źródło” i filtr w liście osób z kursem; przy wyłączonych wynikach imiennych źródła automatyczne scalone w „Automatycznie”.
- Zamknięte po scaleniu PR z D-247.

### B-205 Dziennik zmian ustawień (D-246): odłożone uwagi z review B-199
- Etykiety: `P3`, `audit`, `tech-debt` · Źródło: security i code review B-199 (2026-12-03), decyzja właściciela „do backlogu”.
- Opis: (1) administrator usunięty przy wciąż ważnym access tokenie (do 15 min) dostaje przy zmianie ustawienia 500 zamiast 401 - wpis
  dziennika ma złożony klucz obcy aktora `(organizationId, actorUserId)` do `users`; zapis i tak jest odrzucony (nic się nie zmienia), zły
  jest tylko kod błędu; ten sam przypadek w ustawieniach reakcji (D-244). (2) Zapis ustawień reakcji
  (`risk-group-reaction-settings.service.ts`) woła `organizationSettingsAudit.create` bezpośrednio, z własnym porównaniem - przepiąć na
  wspólne `recordSettingChange` i typować `REACTION_AUDIT_KIND` przez `SettingsAuditKind`.
- Akceptacja: 401 (albo 404) zamiast 500 z testem e2e; jeden sposób zapisu wpisu dziennika.

### B-202 Dashboard C3 (D-244): odłożone uwagi do reakcji automatycznych
- Etykiety: `P3`, `mod:panel`, `jobs` · Źródło: dashboard etap C3.
- Rozstrzygnięte w D-248 (decyzje właściciela 2026-12-03): (1) ponowne przypisanie, gdy kurs ukończono przed kliknięciem; (2) najwyżej
  4 maile na przypisanie (zajęcia z (9) rosną więc najwyżej do 4 na przypisanie plus znacznik maila osoby raz na tydzień); (3) okno pon.-pt.
  8-18 strefy organizacji, job co godzinę; (8) jeden zbiorczy mail na osobę najwyżej raz na 7 dni (jeden rytm na osobę); mail do adminów o
  powtórnych kliknięciach raz dziennie (ostatni bieg okna). Pkt (4) dziś: nadmiar ponad 500 akcji idzie w kolejnej godzinie okna. Zostają
  (4)-(7) oraz (10) z security review D-248: job co godzinę liczy fakty grup
  (`loadGroupFacts`) w każdym biegu w oknie, ok. 10 razy dziennie na organizację z włączoną reakcją - przy wielu organizacjach rozważyć
  znacznik „pełny bieg dziś” albo rzadszy bieg dla przypisań (przypomnienia i tak raz na tydzień przypisania); (11) dzienny mail adminów
  idzie tylko w biegu o 17 - przerwany albo spóźniony (po 18) bieg przesuwa go na kolejny dzień roboczy; rozważyć „godzina >= 17 albo
  pierwszy bieg następnego dnia”; (12) zajęcia `OVERDUE_TRAINING` (znaczniki `digest:` i klucze przypisań) trwają do usunięcia konta -
  opcjonalnie sprzątać znaczniki starsze niż 7 dni i klucze ukończonych/zarchiwizowanych przypisań (security review D-248).
- Opis: (1) **ponowne przypisanie po ukończeniu** - osoba, która już ukończyła kurs z reakcji (albo ma go ręcznie), przy kolejnym kliknięciu
  jest pomijana, bo model dopuszcza jedno niezarchiwizowane przypisanie kursu; do decyzji: archiwizacja ukończonego i nowe przypisanie albo
  inny kurs dla powtórnego kliknięcia; (2) **limit przypomnień o zaległościach** - dziś co 7 dni bez końca, dopóki szkolenie nie jest
  ukończone; (3) **godziny wysyłki** - job o stałej godzinie 07:15 UTC, bez okna 8-18 w strefie organizacji (jak przypomnienia D-233);
  (4) limit 500 akcji na organizację na bieg - nadmiar idzie następnego dnia; (5) dług techniczny: lista grup i typy kontraktu są zdublowane
  (`apps/api/src/dashboard/reactions/risk-group-reactions.dto.ts`, `apps/web/src/lib/risk-group-reactions.ts`) - przenieść do
  `packages/shared` (także nazwy grup w komunikatach API, `GROUP_NAME` w `risk-group-reaction-settings.service.ts`, i `REACTION_COPY` w web);
  (6) migracja i e2e `risk-group-reactions.e2e-spec.ts` sprawdzone tylko w CI (lokalnie bez Dockera, B-085); (7) **rywalizacja o blokadę
  przypisań** (`pg_try_advisory_xact_lock` organizacji): gdy job trafi na ręczne przypisanie w toku, organizacja jest odkładana o dzień, a
  administrator przypisujący w chwili biegu joba dostaje 409 („Trwa inne przypisanie…”); pomysł: ponowienie odłożonych organizacji po kilku
  minutach (zadanie opóźnione `jobs.enqueueDelayed`); (8) osoba z N zaległymi obowiązkowymi kursami dostaje N maili tygodniowo (jeden na
  przypisanie) - rozważyć zbiorczy mail; (9) zajęcia zaległych przypomnień (klucz z numerem tygodnia) rosną co tydzień do ukończenia albo
  usunięcia konta - retencja jak przy kliknięciach, jeśli urosną.
- Akceptacja: decyzja właściciela (1-3), testy e2e z zamrożonym zegarem dla każdej zmiany.

### B-203 Moduł 2: ciemny pokój Karola (`biurko-karola`) - grafika low-poly zamiast sceny z kompozytora
- Etykiety: `P2`, `content`, `mod:m2` · Źródło: D-251 (krok 2a jednolitego interfejsu D-250), 2026-12-03.
- Opis: scena z przedmiotami `biurko-karola` (i `-pion`) to jasny pokój z kompozytora (drewniane biurko, okno w dzień) - sama zmiana koloru
  ściany i podłogi nie daje ciemnego stylu. Potrzebna grafika low-poly (Flux + LoRA `unfooly_style`, jak `biuro-pawla` w module 1) z sześcioma
  wyraźnymi przedmiotami: drzwi (lewa krawędź), kubek, monitor, żółta karteczka, telefon na biurku, plakat (prawa ściana); bez ludzi. Potem
  nowe prostokąty `hotspots` i `portraitHotspots` w `module.json` (zbliżenia zostają). 2026-12-03 serwer ComfyUI był niedostępny.
- Akceptacja: webp w poziomie i w pionie w `assets/images`, punkty klikania na przedmiotach, layout-check modułu 2 zielony (m9, m13).

### B-204 OSINT na telefonie: wariant strony nie powinien przełączać się w trakcie zadania
- Etykiety: `P3`, `web`, `player` · Źródło: code review D-252 (krok 2b jednolitego interfejsu), 2026-12-03.
- Opis: ramka strony OSINT wybiera wariant pionowy po proporcjach (`usePortraitContainer`, próg 0,8). Na 390×844 zapas jest mały: gdy
  w stopce pojawi się status (np. po odsłuchu nagrania) albo lista wyjaśnień w wyniku, stopka rośnie i ramka może przejść na stronę
  poziomą z drobnym tekstem. Zaznaczenia przetrwają (idą po id), ale tekst robi się nieczytelny. Pomysły: na telefonie
  (`usePhoneLayout`) zawsze wariant pionowy albo status/wyjaśnienia w nakładce zamiast w stopce.
- Akceptacja: layout-check sprawdza na 390×844 stan po odsłuchu nagrania i ekran wyniku - `data-variant="portrait"` w obu.
- Do dopisania przy okazji: test wariantu pionowego tła w trzech blokach z D-252 i test kolorów pustych pól ciemnej tablicy.

### B-206 Źródło przypisania (D-247): kliknięcie wciąż do wywnioskowania przy wyłączonych wynikach imiennych
- Etykiety: `P2`, `privacy`, `mod:phishing`, `mod:panel` · Źródło: security review D-247 (ryzyko sprzed zmiany, D-232/D-245).
- Opis: (1) **odcisk terminu** - kurs po kliknięciu (`assignFollowUpCourse`) ma termin = chwila kliknięcia + 14 dni (co do milisekundy), a
  pozostałe źródła koniec dnia (`pathDueDate`, `endOfDayIso`); `GET /course-assignments?courseId=` zwraca `dueDate` w pełnej precyzji, więc
  przy wyłączonych wynikach wiersz „Automatycznie” z terminem spoza 23:59:59.999 to klikający (i godzina kliknięcia). Propozycja: termin kursu
  po kliknięciu na koniec dnia w strefie organizacji (jak `pathDueDate`) i/lub zaokrąglanie `dueDate` do dnia w liście przy wyłączonych
  wynikach (stare wiersze); (2) **„Automatycznie” na kursie spoza ścieżki „Nowi pracownicy”** - kurs po kliknięciu to pierwszy kurs kategorii
  `PHISHING_SOCIAL_ENGINEERING`; jeśli nie należy do ścieżki reakcji „Nowi pracownicy”, każde „Automatycznie” na nim (i licznik w filtrze)
  oznacza kliknięcie z okresu włączonych wyników. Opcje: przyjąć jako ryzyko szczątkowe (dziś), scalać przy wyłączonych wynikach także z
  `ADMIN`/`PATH`, albo nie zwracać źródła dla kursów tej kategorii; (3) `listMyCourses` używa `include` bez `select` - mapowanie jest jawne,
  ale `select` zamknąłby przyszły wyciek pól (`source`, `progress`) przez spread.
- Akceptacja: decyzja właściciela (1, 2), test e2e listy przy wyłączonych wynikach.

### B-207 Propozycje funkcji z makiet „fiolet” (D-257) - poza zakresem przebudowy wyglądu
- Etykiety: `P3`, `web`, `idea` · Źródło: makiety `_incoming/widoki-fiolet/` (2026-12-05); zasada właściciela: „nie dodawaj funkcji z makiet,
  których dziś nie ma - zapisz je w backlogu”.
- Opis: makiety pokazują elementy, których aplikacja nie ma: (1) **wyszukiwarka** w nagłówku panelu administratora; (2) **dzwonek
  powiadomień**; (3) **logowanie kontem Microsoft** na ekranie logowania (SSO Entra ID - backlog v2 w CLAUDE.md); (4) lista **„Co widać w
  wiadomości”** (zgłoszenia/kampanie). Każda wymaga osobnej decyzji (zakres, dane, prywatność), nie tylko wyglądu.
  Z makiety 01 (dashboard, PR 3, D-259): (5) karta **„Reakcje na symulacje”** - wykres pierścieniowy z liczbami zgłosili / bez reakcji /
  kliknęli / wpisali hasło (API podaje dziś odsetki, nie liczby wiadomości; liczby od progu 3 jak reszta); (6) karta **„Ukończenie w
  działach”** - paski procentu ukończenia per dział (dane są w tabeli działów; osobna karta to powtórzenie, decyzja czy zastąpić tabelę);
  (7) karta **„Ostatnie kampanie”** - pasek z kreską na każdego odbiorcę (zgłosił / bez reakcji / kliknął) - **prywatność**: wynik
  pojedynczej osoby w kolejności wysyłki, wymaga progu i decyzji jak wyniki osobowe (D-230); (8) **„odhaczone” rekomendacje** (wykonane
  działania z ptaszkiem, np. „Zarząd ukończył ścieżkę NIS2”) - API zwraca tylko bieżące rekomendacje, bez historii; (9) **awatar z
  inicjałami** w wierszu tytułu dashboardu (dziś w pasku górnym).
  Z makiet 05-07 (strony administratora, PR 6a, D-262): (10) Zespół - **pigułki filtra statusu** (wszyscy / aktywni / zaproszeni) - API
  listy osób nie filtruje po statusie, a filtr po stronie przeglądarki działałby tylko na bieżącej stronie; (11) Zespół - **kolumna postępu
  szkoleń obowiązkowych** per osoba (lista osób nie podaje przypisań); (12) Zespół - przycisk **„Szczegóły”** prowadzący do karty osoby
  (takiej strony nie ma - dziś jest edycja w oknie); (13) Przypisania - kafelek **„Najbliższy termin”** (przegląd kursów nie podaje
  terminów); (14) Kampanie - **podgląd treści maila i poziom trudności** w karcie najbliższej kampanii (lista kampanii podaje tylko
  nadawcę i temat; treść - w szczegółach kampanii przez szablon).
  Z makiet 08-09 (PR 6b, D-263): (15) Zgłoszenia - **lista i szczegóły obok siebie** (dziś szczegóły na osobnej stronie `/reports/[id]`;
  każde otwarcie szczegółów zapisuje wgląd w dzienniku - panel otwierany samym kliknięciem w wiersz zmienia liczbę wglądów, decyzja
  prywatności); (16) Zgłoszenia - **liczby przy pigułkach statusów** (API podaje tylko liczbę dla bieżącego filtra); (17) Zgłoszenia -
  **dział i data względna** w wierszu („Finanse, dziś 10:42” - lista nie podaje działu); (18) Zgłoszenia - przyciski oceny z makiety
  („Prawdziwy atak / Spam / Bezpieczna”, „Podziękuj zgłaszającemu”) - inne statusy niż w aplikacji i nowa wiadomość do pracownika;
  (19) Ustawienia - **zakładki** (Organizacja / Działy / Prywatność / Powiadomienia / Integracje / Dziennik) i przycisk **„Zapisz zmiany”**
  (dziś każda zmiana zapisuje się od razu); (20) Ustawienia - przełączniki, których nie ma: minimalna wielkość działu, powiadomienie
  przełożonego o powtórnym kliknięciu, podsumowanie tygodnia, raport miesięczny dla zarządu, język domyślny.
  Z makiety 04 (osiągnięcia, D-264): (21) **nazwy poziomów** („Poziom 3 / Młodszy detektyw”) - zrobione po polsku (D-340, krok 4:
  `apps/web/src/lib/level-names.ts`), zostają nazwy EN; (22) siatka **6 kolumn** - zostaje do 5 (D-261: rewers karty potrzebuje miejsca na opis
  i przycisk przypięcia).
  Z makiety 10 (logowanie, D-265): (23) link **„Umów demo”** pod kartą logowania (nie ma strony ani formularza demo; dziś pod kartą
  „Nie masz konta? Załóż organizację”; logowanie kontem Microsoft z tej makiety to pkt 3); (24) **obrys pól formularzy w ciemnym
  motywie** - `border-border` ma ok. 1,3:1 względem karty (WCAG 1.4.11 chce 3:1 dla granicy kontrolki); dotyczy całego panelu
  (`components/ui/Fields.tsx`, `_landing/DemoForm.tsx`, `AuthFrame`), do rozważenia `border-border-strong` dla pól (uwaga code-reviewera PR 7).
  Z makiet 03 i modul-1 (ekran startu modułu, PR 8a, D-266): (25) plakietka **„Moduł 4 z 5”** - ekran startu zna numer modułu, ale nie
  liczbę modułów ścieżki/biblioteki; (26) plakietka **„Obowiązkowy do 12 grudnia”** - termin przypisania nie trafia dziś do odtwarzacza;
  (27) makieta 03 - osobna **strona szczegółów kursu w panelu** (z bocznym menu) z sekcjami **„Czego się nauczysz”** (lista celów - nowe
  pole treści modułu, PL i EN) i **„Do zdobycia”** (osiągnięcia możliwe w module, z ukrytym „???”) - dziś ten moment pokazuje ekran startu
  w odtwarzaczu, a treść modułów nie ma listy celów.
  Z makiety modul-5 (ramka odtwarzacza, PR 8b, D-267), ZROBIONE w 9a/9b (D-273, D-274; tylko komputer od 1024×600): (28) **układ ramki z makiety** - okrągłe „Wstecz”/„Dalej” po bokach sceny (z podpisem),
  napisy lektora w osobnym pasku pod sceną, kreski postępu (segment na blok) pod napisami, plakietka typu bloku („Historia”) przy tytule;
  licznik „Krok N z M” - NIE (decyzja właściciela 2026-12-06). Zmiana układu, nie kolorów: dotyka trybów telefonu, kontenerów zapytań
  `pbar` i większości sekcji layout-check.
  Z review 8c-1 (D-270), ZROBIONE w 8c-2 (D-271; zostały bez zmian: portale i przyciski `bg-ink text-paper` - opis w D-271; notatki amber mają stałe kolory
  `amber-*`, więc wyspy nie potrzebują): (29) konsole i nakładki `bg-ink text-white` (przesłuchanie,
  rozmowa na żywo, OSINT, zbliżenia na scenie `bg-ink/80`, easter egg, koniec modułu) - przypiąć do stałego ciemnego koloru, inaczej po
  przełączeniu biel na bieli; LiveCall `bg-white … text-ink` (przycisk na konsoli) - to samo; notatki amber (`player/notes.tsx`, „Najważniejsze
  wnioski” w SummaryBlock) i `BrowserWindow` - `data-theme="light"`; przyciski `bg-ink text-paper` w blokach staną się białymi pigułkami -
  decyzja: zostawić czy `accent-solid` (dawniej `accent-fill`, D-290) jak w panelu; okna bloków są portalem do `<body>` (poza ramką) - motyw nadać im osobno.
- Akceptacja: decyzja właściciela per pozycja; przyjęte - osobne zgłoszenia.

### B-227 Liga działów „cały czas” czyta wszystkie ukończenia organizacji (D-309) - ZROBIONE (2026-12-11)
- Rozwiązanie: `courseAssignment.groupBy({ by: ['userId'], _count })` w lidze pracownika (`GET /gamification/departments`) i w lidze
  dashboardu admina (`StandingService`); `buildLeague` przyjmuje `count` na osobę (pominięte = 1). Wyniki bez zmian (test równoważności).
- Etykiety: `P3`, `api`, `perf` · Źródło: code review PR 11a przebudowy (#328), 2026-12-11.
- Opis: `GET /gamification/departments?period=all` pobiera po jednym wierszu na KAŻDE ukończenie w organizacji (także archiwalne), a
  endpoint woła każdy pracownik przy wejściu na stronę rankingu (strona pobiera oba okresy). Kwartał ma granicę czasu, „cały czas” - nie.
  Propozycja: `courseAssignment.groupBy({ by: ['userId'], _count })` i `buildLeague` przyjmujący liczbę ukończeń na osobę (wspólne z
  ligą na dashboardzie admina, D-240).
- Akceptacja: jedno zapytanie zagregowane zamiast listy wierszy; testy ligi (dashboard i ranking) bez zmian wyników.

### B-226 Indeks na odbiorcach kampanii pod oś czasu osiągnięć (D-307)
- Etykiety: `P3`, `api`, `perf`, `migracja` · Źródło: security review PR 10a przebudowy, 2026-12-11.
- Opis: `GET /gamification/activity` szuka zgłoszeń symulacji po `userId` i sortuje po `reportedAt`, a `phishing_campaign_recipients` ma
  indeksy tylko `organizationId`, `campaignId`, `scheduledAt` i unikalny `(campaignId, userId)` - każde wejście na stronę osiągnięć czyta
  wszystkich odbiorców organizacji. Przy dzisiejszej skali bez znaczenia; przy kilku tysiącach osób i dziesiątkach kampanii - dziesiątki
  tysięcy wierszy na żądanie. Propozycja: indeks `(organizationId, userId, reportedAt DESC, id DESC)` osobną migracją (do człowieka, reguła 11).
  Pozostałe źródła osi (`user_badges`, `course_assignments`) mają indeks na `userId` i kilkanaście wierszy na osobę.
- Akceptacja: migracja z indeksem, `EXPLAIN` zapytania osi na danych demo używa indeksu; e2e osi bez zmian.

### B-225 Zmiana statusu zgłoszenia nie sprawdza statusu widzianego przez admina (D-301)
- Etykiety: `P3`, `api`, `mod:threat-reports` · Źródło: code review PR 3 przebudowy, 2026-12-11.
- Opis: `POST /threat-reports/inbox/:id/status` porównuje z aktualnym statusem w bazie, nie z tym, który admin widział. „Oznacz: Zagrożenie”
  z listy (albo ze szczegółów) nadpisze bez 409 status, który ktoś inny w międzyczasie zmienił na „Bezpieczne”. Propozycja: opcjonalne
  `expectedStatus` w `ChangeStatusDto` (warunek w `updateMany`), wysyłane z listy i szczegółów. Zachowanie istniało przed D-301.
- Akceptacja: test e2e - zmiana z nieaktualnym `expectedStatus` daje 409 i nie dopisuje zdarzenia; izolacja A/B bez zmian.

### B-224 Wspólna lista (`RowList`) i Zespół: odłożone po review (D-300)
- Etykiety: `P3`, `tech-debt`, `mod:web` · Źródło: code review PR 2 przebudowy, 2026-12-11.
- Opis:
  - Lista kluczy sortowania Zespołu jest w dwóch miejscach (`USER_SORTS` w API, `SORTS` w `UsersPageClient.tsx`) - przenieść do
    `packages/shared`. API waliduje (`IsIn`), więc rozjazd daje najwyżej brak sortowania, nie błąd bezpieczeństwa.
  - `?dzial=` spoza listy działów (np. usunięty dział ze starego linku): pusta lista, a select pokazuje „Wszystkie działy”.
  - Regresja układu na 390 px z otwartym potwierdzeniem usunięcia (colSpan) sprawdzona tylko ręcznie w Playwright - dopisać przypadek do
    `scripts/layout-check.mjs` albo osobnego testu przeglądarkowego.
  - Brak testu: nieudane DELETE zostawia fokus na „•••” wiersza (dziś test sprawdza treść błędu).
- Akceptacja: decyzja właściciela per pozycja.

### B-223 Menu boczne „dashboard-saas”: drobne po review (D-298)
- Etykiety: `P3`, `ux`, `mod:web` · Źródło: code review PR 1 przebudowy, 2026-12-10.
- Opis:
  - Szkielety ładowania `courses/loading.tsx` i `courses/achievements/loading.tsx` są bez menu (na czas ładowania menu boczne znika);
    szkielety pod `/dashboard/**` renderują pełny `AppShell`. Ujednolicić (np. `loading` w layoutcie z menu).
  - `courses/error.tsx` (komponent kliencki) renderuje się na tokenach `:root` - bez motywu panelu.
  - `theme-color` paska przeglądarki zależy tylko od motywu systemu, nie od wyboru „Jasny”/„Ciemny” w menu.
  - Nieaktualne komentarze o usuniętych `Topbar`/`UserMenu` (`AvatarSettings.tsx`, `avatar-events.ts`, `use-logout.ts`, `use-my-avatar.ts`,
    `PendingHeader.tsx`, `courses/page.test.tsx`, `dashboard/users/page.test.tsx` - nazwa testu, `api/users/me/avatar/route.ts`); zdarzenie
    zmiany avatara nie ma już odbiorcy (menu pokazuje inicjały) - decyzja: avatar w wierszu menu czy usunięcie zdarzenia.
  - Cookie `unfooly_theme` bez `Secure` (wartość niewrażliwa, serwer czyta przez białą listę).
  - `RolesGuard` nie sprawdza `via: 'report-addin'` na trasach bez `@Roles` - dziś bez skutku (token dodatku przyjmuje tylko jeden kontroler),
    obrona na przyszłość (security review).
  - (runda 2, 2026-12-11) `/courses/ranking` dziedziczy szkielet `courses/loading.tsx` (karta modułu zamiast tabeli) - własny
    `ranking/loading.tsx` w PR 11 (Ranking). Dymek „i” (`InfoTip`) liczy przesunięcie raz po otwarciu - obrót telefonu przy otwartym
    dymku go nie przelicza.
- Akceptacja: decyzja właściciela per pozycja.

### B-222 Migawki wyników: wspólna faza przeliczania i alert różnicowania (D-293)
- Etykiety: `P3`, `security`, `mod:phishing` · Źródło: security review listy kampanii z wynikiem (D-293), 2026-12-10.
- Opis:
  - ~~Migawki `overview`, `campaign:<id>` i `campaign-list` jednej organizacji przeliczają się niezależnie (moment wybiera pierwsze żądanie
    po TTL), więc ORG_ADMIN może dostać 2-3 odczyty tej samej kampanii na godzinę. Wyrównać do wspólnych granic (`floor(now/TTL)`), tak by
    wszystkie klucze organizacji miały tę samą fazę.~~ Zrobione (D-294): wspólne okna i stan na początek okna; test e2e z zamrożonym
    zegarem - trzy widoki dają ten sam `dataAsOf`.
  - Widoki dashboardu z przesuwnym opóźnieniem (`StandingService` - wyniki kampanii w pakiecie dowodów, `InsightsService`, reakcje na
    grupy ryzyka, zgłoszenia kierownika) mają opóźnienie liczone od chwili żądania, bez kwantyzacji do pełnych godzin. Rozważyć ten sam
    stan na początek okna co migawki (uwaga: to skraca minimalne opóźnienie z godziny do 0-60 min - decyzja właściciela).
  - Drobne po D-294: `campaignsCount` przeglądu liczony na żywo (od `now`, nie `asOf`); zapisy zatwierdzone kilka sekund po granicy
    ze znacznikiem sprzed niej (np. `sentAt` ze startu zadania wysyłki) - ewentualnie liczyć migawkę dopiero ~1 min po granicy; lista
    kampanii to 4 `groupBy` - przy dużych organizacjach jedno zapytanie z `COUNT(*) FILTER`; opcja „stan na `W - TTL`” (opóźnienie
    1-2 h zamiast 0-1 h) - decyzja właściciela.
  - Lista kampanii robi z różnicowania K1 (suma `overview` minus suma widocznych kampanii) jedno żądanie - podbić pozycję „alert
    audytowy różnicowania” (np. kampanie z 1-2 odbiorcami zakładane seriami).
  - Koszt: `groupBy` listy liczy wszystkie kampanie organizacji, lista pokazuje 500 najnowszych - zawęzić przy bardzo dużych organizacjach.
- Akceptacja: decyzja właściciela; test e2e z zamrożonym zegarem - trzy widoki dają ten sam `dataAsOf`.

### B-221 Szukanie: znaki `%`/`_` w innych listach i wydajność skrzynki zgłoszeń (D-292)
- Etykiety: `P3`, `bug`, `mod:organizacje` · Źródło: CI i security review PR #308 (skrzynka zgłoszeń v2), 2026-12-10.
- Opis:
  - ZROBIONE (2026-12-10): Prisma `contains` nie escapuje wildcardów LIKE - wspólny `escapeLike` (`apps/api/src/common/like-pattern.ts`)
    w skrzynce zgłoszeń, liście użytkowników i tabeli osób na dashboardzie, z testami e2e; oba DTO mają `@MaxLength(100)`.
    Nowe szukanie przez `contains` na wejściu użytkownika musi przejść przez `escapeLike`.
  - Skrzynka zgłoszeń: szukanie to ILIKE `%…%` po zgłoszeniach jednej organizacji (indeks `[organizationId, createdAt]`); przy dużych
    skrzynkach rozważyć indeks trigramowy (migracja - człowiek) i limit żądań szukania. Na telefonie lista nie ma sortowania.
- Akceptacja: decyzja właściciela o indeksie trigramowym i limicie szukania, gdy skrzynki urosną.

### B-220 „Sprawdź maila” - dodatkowe domeny organizacji i strojenie reguł (D-288)
- Etykiety: `P3`, `mod:zgloszenia` · Źródło: code i security review PR 1 „Sprawdź maila” (D-288), 2026-12-08.
- Opis:
  - Druga domena własnej firmy w innej końcówce (`firma.com.pl` przy skrzynce `firma.pl`) daje „Średnie ryzyko” na zwykłej poczcie
    wewnętrznej - świadomie (nie da się odróżnić od podszycia „na prezesa”). Rozwiązanie: lista dodatkowych domen organizacji ustawiana
    przez admina (najlepiej zweryfikowanych DNS) i przekazywana do okienka (wymaga połączenia dodatku albo pliku dodatku per organizacja).
  - Marki spoza list w rzadkich końcówkach (`mbank.cz`, `inpost.it`, `inpost.co.uk`, `docusign.eu`) dają średni „ta sama nazwa, inna
    końcówka” - dopisywać do `BRANDS` po zgłoszeniach fałszywych alarmów.
  - Ograniczenia z `docs/outlook-addin.md` (gołe adresy w mailach tekstowych, QR, przekierowania przez domeny marek, linki `//`, bramki
    Proofpoint/Mimecast/Barracuda) - rozważyć przy ocenie AI (D-288, PR 2).
  - Z review PR 2 (ocena AI): jedna osoba mogła w ok. 10 h wyczerpać dzienny limit organizacji (200) - nieaktualne od D-289 (osoba:
    5 na dobę); brak globalnego dziennego limitu kosztów ponad organizacjami (każda wymaga zweryfikowanej domeny). Zrobione w PR 3:
    przycinanie sumaryczne do budżetu w bajtach UTF-8, rodzaj `MAIL_ANALYSIS_AI` w historii ustawień, oznaczenie „może się mylić”.
  - Z PR 3: flaga „po sprawdzeniu” pochodzi z parametru adresu okienka zgłoszenia (`?po-sprawdzeniu=1`) - pracownik może ją ustawić
    sam, ale wpływa wyłącznie na podział własnego zgłoszenia w wynikach (w ocenie ryzyka liczy się zwyczajnie). Zgłoszenie po
    sprawdzeniu, gdy okienko „Sprawdź maila” nie zdążyło pokazać oceny (awaryjny przycisk po 20 s), nie jest oznaczane.
  - Z review PR 3: linki do oceny AI idą z pełnymi parametrami (bywają sygnałem, np. `redirect=`, ale mogą nieść jednorazowe tokeny -
    reset hasła, link logowania, token naszej symulacji `/t/...`) - decyzja właściciela: wycinać wartości parametrów czy zostawić
    (dziś opisane w okienku, panelu i checkliście prywatności). BFF tras dodatku (`/api/outlook/report`, `/analyze`) parsuje ciało bez limitu rozmiaru,
    zanim sprawdzi token i origin (API odrzuca > 100 kB) - rozważyć sprawdzenie `Content-Length` przed `request.json()`.
- Akceptacja: decyzja właściciela o liście domen organizacji; testy w `src/lib/outlook-mail-analysis.test.ts` dla każdego nowego wyjątku.

### B-219 Dodatek „Zgłoś phishing” - sprzątanie tokenów i odłożone uwagi z review (D-285)
- Etykiety: `P3`, `mod:zgloszenia`, `rodo` · Źródło: code i security review PR 1 dodatku Outlook (D-285), 2026-12-08.
- Opis:
  - Wygasłe i odwołane tokeny osoby znikają tylko przy wydaniu jej nowego tokenu albo z kontem/organizacją - u osoby, która nie połączy
    dodatku ponownie, wiersz (hash, znaczniki czasu) zostaje bezterminowo. Job cykliczny per organizacja przez `runInOrgContext` (generyczny
    bypass tej tabeli celowo nie widzi), wzorzec `PendingOrganizationCleanupService`; po wdrożeniu uzupełnić checklistę prywatności.
  - Limity żądań: trasy dodatku mają podniesione limity per IP (firma za jednym NAT); właściwe limity są per osoba w bazie. Rozważyć
    osobny tracker per token/osoba dla `GET /threat-reports/addin/me` i `POST /report-tokens`, jeśli pojawi się nadużycie. Formularz w panelu
    (`POST /threat-reports`, 10/min per IP) ma ten sam problem za NAT - podnieść albo przenieść na limit per osoba.
  - Dla PR 2 (panel i dodatek): BFF przekazuje `X-Report-Token` i go nie loguje (API nie ma CORS); dodatek przycina treść i nagłówki do
    limitów DTO (20 000 znaków - nagłówki prawdziwych maili z ARC/DKIM bywają dłuższe) albo podnosimy limit dla trasy dodatku; podgląd i
    potwierdzenie przed wysłaniem egzekwuje UI (API go nie wymaga); skrzynka zgłoszeń pokazuje `source`. **Zrobione w PR 2 (D-286)**:
    `proxyReportAddin` bez logowania tokenu, przycinanie w `public/outlook/report-payload.js` (test zgodności z limitami DTO), podgląd
    przed „Wyślij zgłoszenie”, oznaczenie „z Outlooka” w skrzynce. Szczegół zgłoszenia (`/reports/[id]`) źródła jeszcze nie pokazuje.
  - Sprawdzenie na prawdziwym Outlooku (web, nowy Outlook dla Windows, klasyczny, Mac) przed włączeniem u klientów: lista domen
    `frame-ancestors` (zawęzić do domen faktycznie widzianych, rozważyć usunięcie `'self'` i `*.officeapps.live.com`), działanie Office.js
    pod CSP i test podrobionego hosta w oknie łączenia - checklista w `docs/outlook-addin.md`.
  - Z security review PR 2 (do decyzji właściciela): limit 5 aktywnych tokenów odwołuje najstarszy - rozważyć odmowę ponad limit albo
    usuwanie tylko nieużywanych (`lastUsedAt = null`), żeby nadmiarowe wydania nie odłączały używanego Outlooka. Okno łączenia nie odświeża
    sesji panelu (15 min ciasteczka `access_token`) - rozważyć stronę pośrednią pod middleware.
  - Logowanie z `?po=outlook`: linki „Nie pamiętasz hasła” i rejestracja gubią parametr (po resecie hasła pracownik wraca do okna łączenia
    ręcznie).
- Akceptacja: job z testem e2e (zamrożony zegar, izolacja A/B) albo świadoma decyzja w `docs/decisions.md`; checklista z `docs/outlook-addin.md` odhaczona.

### B-218 Limit rozmiaru ciała żądania przed `formData()` w trasach uploadu BFF
- Etykiety: `P3`, `security`, `tech-debt` · Źródło: security review PR 2 generatora szablonu ze zrzutu (D-284), 2026-12-07.
- Opis: trasy BFF z plikiem (`/api/phishing/templates/generate`, `lib/avatar-image-routes.ts`, `lib/import-routes.ts`) wołają
  `request.formData()`, które wczytuje całe ciało do pamięci, a dopiero potem sprawdzają rozmiar pliku. Kontrola origin i obecności cookie
  przed nim nie chroni przed `curl` z podrobionym `Origin` i dowolnym cookie; ani Next 14, ani `Caddyfile` nie ograniczają rozmiaru ciała,
  więc bardzo duże żądanie może wyczerpać pamięć kontenera web.
- Akceptacja: odrzut po nagłówku `Content-Length` (limit pliku + zapas na multipart, przed `formData()`, wspólny helper dla trzech tras,
  z testem) albo globalny `request_body { max_size … }` w Caddy (zmiana `Caddyfile` - do właściciela).
- Też z tego review (do rozważenia): ostrzeżenie przy wgrywaniu mówi „nie jest u nas zapisywany” - po ustaleniu okresu retencji danych
  wejściowych w DPA z Anthropic dopisać go (checklista prywatności, pozycja dostawcy AI).

### B-217 Generator szablonu ze zrzutu - sprzątanie dziennika i przetwarzanie w UE (D-284)
- Etykiety: `P3`, `mod:phishing`, `rodo` · Źródło: plan i decyzje właściciela przy D-284, 2026-12-07.
- Opis:
  - `phishing_template_generations` rośnie bez końca (wpisy starsze niż 24 h nic nie liczą) - job sprzątający wpisy starsze niż np. 30 dni
    (wzorzec: `PendingOrganizationCleanupService`, `runInOrgContext` per organizacja).
  - Przetwarzanie zrzutu w UE (Amazon Bedrock, Frankfurt) zamiast Claude API w USA - port `PhishingDraftGenerator` pozwala podmienić
    dostawcę bez zmiany reszty; wrócić, gdy klient zażąda przetwarzania wyłącznie w UE.
  - Ewaluacja jakości szkiców na zestawie zanonimizowanych zrzutów (czy model zastępuje dane osobowe i marki, czy lekcja jest konkretna).
  - Z security review PR 1 (odłożone): (W3) zapis i edycja szablonu (`POST`/`PATCH /phishing/templates`) nie wycinają gołych adresów
    stron i numerów z tekstu - ostrzeżenie albo odrzucenie wspólne dla obu tras (decyzja właściciela); (D2) przy sprzątaniu zerować
    `actorUserId` starszych wpisów; (D3) `UserThrottlerGuard` (limit per użytkownik, nie tylko per IP) na `POST generate`;
    (D4) semafor na dekodowanie obrazów (pamięć przy równoległych żądaniach; limit pikseli obniżony do 25 Mpx już w PR 1).
  - Z code review PR 1: limit 100 własnych szablonów (`count` + `create`) w `create` i istniejącym `clone` nie jest race-safe - wspólny
    helper z `pg_advisory_xact_lock` i test limitu dla `POST /phishing/templates`.
  - Z code review PR 1, runda 2: błąd sieci po naszej stronie (DNS, `ECONNREFUSED`) zużywa limit jak przekroczony czas (świadomie, W1) -
    rozróżnić, jeśli będzie się zdarzać; redakcja gołych domen łapie nazwy plików (`faktura.pdf`) i skróty bez spacji (`Dr.Kowalski`) -
    rozważyć wyjątek dla rozszerzeń, które nie są domenami najwyższego poziomu (`pdf`, `docx`, `xlsx`).
  - Z code review PR 2 (panel): szkic (zużyte miejsce w limicie) żyje tylko w pamięci strony - przejście w aplikacji przez menu AppShell
    go gubi bez ostrzeżenia (`beforeunload` łapie tylko przeładowanie i zamknięcie karty; ograniczenie znane z edytora, B-190). Rozważyć
    zapis szkicu w `sessionStorage` albo strażnika nawigacji wspólnego z edytorem. Licznik po zerwanym połączeniu odświeża się dopiero po
    przeładowaniu strony (komunikat to mówi).
- Akceptacja: job z testem e2e (zamrożony zegar, izolacja A/B) albo świadoma decyzja w `docs/decisions.md`.

### B-216 Dashboard, część 4 - odłożone z review (D-281) - NIEAKTUALNE (układ cofnięty, D-283)
- Etykiety: `P3`, `mod:dashboard` · Źródło: code i security review PR „Pozostałe zakładki dashboardu” (D-281), 2026-12-07.
- Opis:
  - Zakładka Symulacje pobiera `GET /phishing/campaigns` (do 100 kampanii ze statystykami), a karta „Ostatnie kampanie” pokazuje 3 - parametr
    `?limit=` w API, gdy lista urośnie.
  - `minutesText` (`lib/dashboard-format.ts`) i `formatDuration` (`overview/overview-format.ts`) - ten sam format godzin, różne zaokrąglenie
    do 90 min (zmiana z ułamkiem „1,5 min”); scalić przy następnej zmianie formatowania.
  - `PhishingTrendChart` z jednym miesiącem, w którym ma wartość tylko jedna seria - „brak danych” dużą czcionką; dopisać test i mniejszy zapis.
  - Skracane teksty Przeglądu (`title`) nie są dostępne z klawiatury ani na dotyku - pełny tekst jest w zakładkach i na telefonie; do audytu WCAG.
- Akceptacja: punkty zamknięte albo świadomie odrzucone w `docs/decisions.md`.

### B-215 Dashboard w zakładkach - odłożone z review PR 3 (D-280) - NIEAKTUALNE (układ cofnięty, D-283; indeks `threat_reports` dalej do pomiaru, bo API zostało)
- Etykiety: `P3`, `mod:dashboard`, `ux` · Źródło: code review PR „Dashboard w zakładkach, Przegląd” (D-280), 2026-12-07.
- Opis:
  - Podgląd dashboardu na stronie głównej (`apps/web/src/app/_landing/DashboardPreviewBody.tsx`) dalej pokazuje stary układ (`RiskCard`,
    `KpiGrid`), wbrew D-258 pkt 6 - decyzja właściciela 2026-12-07: osobny PR po części 4 (żeby nie przebudowywać go dwa razy); wtedy też
    nieaktualny komentarz w `dashboard-grid.ts`.
  - Zakładki na telefonie: przy wejściu na dalszą zakładkę (np. `?widok=dowody`) aktywna pigułka nie przewija się do widoku; `scroll={false}`
    zostawia pozycję przewinięcia z poprzedniej zakładki.
  - Zmiana czasu do pierwszego zgłoszenia na kafelku w minutach („150 min”), choć wartość obok jest w godzinach i minutach.
  - Mieszczenie Przeglądu na jednym ekranie sprawdzamy na danych demo i organizacji testowej - brak zestawu „max” (4 długie rekomendacje,
    2 długie tematy zgłoszeń, link „Jeszcze…”) w `scripts/screenshot-dashboard.mjs`.
  - Martwa reguła `.dash-band-alt` w `globals.css` po usunięciu `DashboardBand` (pilnuje jej `theme-contrast.test.ts`).
  - Odmiana „działy od {N} osób” przy progu działu 2-4 (dziś 5 - poprawnie).
  - `reports.toReviewNow.count` bez dolnej granicy daty liczy wszystkie zgłoszenia organizacji - przy wzroście sprawdzić indeks
    `(organizationId, kind, status, createdAt)` na `threat_reports`.
  - Kolejność Tab na komputerze w pierwszym wierszu Przeglądu: środek, prawa, lewa kolumna (DOM jak na telefonie) - do audytu WCAG 2.4.3.
  - `OverviewKpis`: id nagłówka kafelka z etykiety (NFD + regex) zamiast `useId()`.
- Akceptacja: punkty zamknięte w części 4 (`feat/dashboard-zakladki-reszta`) albo osobnym PR podglądu strony głównej.
- Stan po części 4 (D-281, 2026-12-07): zamknięte - przewijanie aktywnej zakładki i pozycji strony, zmiana czasu w „X godz. Y min”, zestaw
  „max”, `.dash-band-alt`, odmiana „działy od N osób”, `useId` w kafelkach. Otwarte: podgląd na stronie głównej (osobny PR, następny),
  indeks `threat_reports` (do pomiaru przy wzroście), kolejność Tab w pierwszym wierszu Przeglądu (audyt WCAG).
- Stan po D-282 (2026-12-07): podgląd na stronie głównej w układzie Przeglądu, `dashboard-grid.ts` usunięty - zamknięte. Otwarte: indeks
  `threat_reports`, kolejność Tab (jak wyżej).

### B-214 Postęp szkoleń poszczególnych osób poza dashboardem a wyniki osobowe (D-279)
- Etykiety: `P2`, `prywatność`, `do decyzji właściciela` · Źródło: PR „Status pracowników” (D-279), 2026-12-07.
- Opis: D-279 objął Status pracowników i CSV dashboardu bramką wyników osobowych (jak „Pokaż osoby”). Te same dane osób (e-mail,
  imię i nazwisko, postęp szkoleń) wychodzą jednak dalej bez bramki i bez dziennika:
  - `GET /dashboard/evidence` - „Pobierz pakiet dowodów” (do 5000 ukończeń z e-mailem, imieniem, nazwiskiem, działem, kursem i datą,
    plus ścieżka zarządu z numerami certyfikatów; `standing.service.ts`) - jedno kliknięcie z karty „Zgodność i audyt”;
  - `GET /certificates/paths/:pathId/people` - postęp ścieżki szkoleń per osoba;
  - panel przypisań kursu (`/dashboard/assignments`, `CourseAssignmentsPanel` - kto ukończył, kto po terminie) i lista pracowników
    (`/dashboard/users`) - narzędzia pracy (przypisywanie, przypomnienia).
  Decyzja właściciela 2026-12-07 (security review D-279): na później - w D-279 tylko Status pracowników i CSV.
- Akceptacja: właściciel decyduje, czy postęp szkoleń konkretnej osoby to „wynik osobowy” wszędzie (bramka + dziennik także w
  przypisaniach), czy tylko w zestawieniach na dashboardzie; decyzja w `docs/decisions.md`.

### B-213 Layout-check: flake w sekcji `koniec` ucina kolejne sekcje pełnego przebiegu
- Etykiety: `P2`, `web`, `testy` · Źródło: PR quizu z makiety (D-277), 2026-12-07.
- Opis: timeout w ostatnim przypadku sekcji `koniec` (360x740, moduł 5 en; znany od #283) przerywa cały skrypt. Sekcje stojące w pliku po
  niej (`monitor`, `prosty`) nie biegły więc w pełnych przebiegach - dokańczanie uruchamiało tylko `jezyk,start,pseudo`. Wyszło przy D-277:
  sekcja `monitor` czekała na grafikę monitora usuniętą w D-271, czyli od D-271 nie mogła przejść, i nikt tego nie widział. Pełny przebieg
  przy D-277 (bez flake'a) pokazał też błąd w `mobile-module`: 360x740, blok `ten-mail` - rozmiar załącznika „412 KB)” ucięty w poziomie
  przez okno poczty (s3). D-277 nie dotyka bloku poczty ani szerokości treści na telefonie, więc to stan wcześniejszy - do naprawy osobno.
- Akceptacja: (1) błąd w jednym przypadku nie przerywa przebiegu - kolejne sekcje biegną, na końcu lista błędów i kod wyjścia ≠ 0;
  (2) przyczyna timeoutu `koniec` 360x740 en znaleziona albo przypadek stabilny; (3) skrypt wypisuje na końcu, które sekcje przebiegły
  (opis PR zawiera tę listę).

### B-212 Obrys fokusu na CC i głośniku odtwarzacza (D-274)
- Etykiety: `P3`, `web`, `a11y` · Źródło: code review PR 9b (D-274).
- Opis: przyciski CC i głośnika (`NarrationControls`, także na ekranie startu modułu) mają domyślny obrys fokusu przeglądarki, a sąsiedni
  X i [Odtwórz] - `FOCUS_RING`. Na komputerze stoją razem w lewym górnym rogu na ciemnym tle, więc różnica jest widoczna.
- Akceptacja: CC i głośnik z `FOCUS_RING` (oba miejsca użycia), test klas; layout-check bez zmian.
- **Stan 2026-12-07: ZROBIONE.** `FOCUS_RING` na CC, głośniku, suwaku głośności i „Wycisz lektora” w `NarrationControls` (jeden
  komponent - odtwarzacz i ekran startu modułu); test w `NarrationBar.test.tsx`. Layout-check: nie dotyczy (`outline` nie zmienia układu).

### B-211 Ekran końca modułu: podpisy z makiety i ciemne okienko nagrody (D-272)
- Etykiety: `P3`, `web`, `api`, `mod:grywalizacja`, `decyzja` · Źródło: PR 8d przebudowy „fiolet” (D-272) i jego code review.
- Opis: (1) makieta `modul-4-koniec` ma podpisy pod kafelkami - „5 z 5 dobrych odpowiedzi” (wynik) i „razem 14 870 XP” (punkty); API ich
  nie zwraca (odpowiedź /progress i dane ukończonego kursu), więc dziś jest tylko „szacowany N min” pod czasem; (2) okienko nagrody
  (`RewardDialog`, D-199) to portal do `<body>` poza `data-theme="dark"` - na ciemnym ekranie końca wyskakuje białe okno (czytelne, ale
  odstaje od fioletu); (3) etykiety ekranu („Wynik”, „Zasady na wynos”) zostają po polsku przy treści EN.
- Akceptacja: decyzja właściciela per punkt; (1) wymaga zmiany API (liczba dobrych odpowiedzi, suma XP gracza), (2) - motyw okienka
  przekazany z ekranu, który je otwiera (tło portalu przezroczyste, bo reguła ciemnego motywu ustawia `background`).
- **Stan 2026-12-07: pkt 1 i 2 ZROBIONE (D-275).** Zostaje pkt 3 - etykiety odtwarzacza po angielsku przy treści EN: dotyczy całego
  odtwarzacza (Dalej, Wstecz, Sprawdź, Start, ekran końca), nie tylko ekranu końca; bez frameworka i18n (CLAUDE.md, „Czego NIE robić”) -
  słownik etykiet PL/EN wybierany językiem treści. Do decyzji właściciela.

### B-210 Nazwa przypiętej odznaki po stuknięciu na karcie gracza (D-268)
- Etykiety: `P3`, `web`, `a11y`, `mod:grywalizacja` · Źródło: code review D-268 (karta gracza na `/courses`).
- Opis: karta pokazuje przypięte odznaki 44 px z nazwą w `title` (podpowiedź myszą) i `alt` (czytniki ekranu) - na ekranie dotykowym nie
  da się sprawdzić nazwy. Ranking i nagłówek profilu mają na to przycisk z dymkiem po stuknięciu (`PinnedBadges`, 24 px).
- Akceptacja: stuknięcie odznaki na karcie pokazuje jej nazwę (wspólny mechanizm z `PinnedBadges`), Escape/stuknięcie obok chowa.

### B-209 Rangi odznak a kolory ramek nowego zestawu (D-261) i PNG odznak do maili/certyfikatów
- Etykiety: `P3`, `web`, `mod:grywalizacja`, `decyzja` · Źródło: PR 5 przebudowy „fiolet” (D-261), zestaw `_incoming/odznaki/`.
- Opis: (1) kolor ramki odznaki w zestawie oznacza rangę, ale dla części odznak różni się od rangi w katalogu (migracja
  `20260928200000_achievements`): „Moduł bez skazy”, „Pełny zapis”, „Najpierw pytam IT” - w zestawie rzadka (niebieska), w bazie
  `LEGENDARY`; „Pierwszy moduł ukończony” - w zestawie zwykła (fioletowa), w bazie `MILESTONE` (bazy nie ma rangi „zwykła”);
  „Trzy moduły” - kamień milowy w obu. Dziś podpis pod odznaką pokazuje rangę z bazy, więc kolor ramki i podpis mogą się nie zgadzać.
  Do decyzji: zmiana rang w bazie (nowa migracja - merge ręczny, wpływ na XP i rewers karty `bg-rank-*`) albo przekolorowanie ramek
  w SVG. (2) zestaw ma też wersje PNG (256 px) - dziś żaden mail ani certyfikat nie pokazuje odznak, więc nie są w repo; dołożyć, gdy
  powstanie mail „nowe osiągnięcie” albo odznaka na certyfikacie.
  (3) security review D-261 (do rozważenia): nagłówek `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`
  dla `/achievements/:path*` w `next.config.mjs` - plik SVG otwarty wprost jest dokumentem w originie aplikacji; dziś pliki są czyste
  (test białej listy elementów), nagłówek to druga linia obrony na przyszłe podmiany.
- Akceptacja: decyzja właściciela co do (1); (2) przy pierwszym użyciu odznak poza przeglądarką; (3) osobny mały PR.

### B-208 Eksport PNG/ICO logo w nowym kolorze kropki (#8B5CF6, D-257)
- Etykiety: `P3`, `brand` · Źródło: PR 1 przebudowy „fiolet” (D-257).
- Opis: pliki rastrowe zostały z kropką `#6C5CE7`: `docs/brand/logo/{png/*,favicon.ico,preview.png}`,
  `apps/web/public/brand/{png/*,favicon.ico,icon-192.png,icon-512.png}` (m.in. logo w e-mailach `brand/png/unfooly-wordmark-1600.png`).
  SVG są już w nowym kolorze. Do tego grafiki z dawnym akcentem wpisanym w obraz (bez podmiany, decyzja właściciela): okładki i grafiki
  modułów (`packages/content/modules/*/assets`, m.in. sceny modułu 3 i miniatura), `apps/web/public/og/og-unfooly.svg` (podgląd linku),
  certyfikat PDF (`apps/api/src/certificates/certificate-pdf.ts` - akcent w tekście nagłówka na białym, #8B5CF6 nie ma tam AA).
- Akceptacja: eksport PNG/ICO z obecnych SVG (te same wymiary), decyzja co do certyfikatu i obrazu OG.

### B-194 Niestabilny test `CoursePlayer.shell.test.tsx` („po błędzie serwera blokada jest zdjęta”)
- Etykiety: `P3`, `test`, `tech-debt` · Źródło: CI PR #235 (2026-11-30) - przekroczony czas 5000 ms na CI, zielone po ponowieniu, lokalnie zielone.
- Akceptacja: przyczyna (timery/oczekiwanie na stan) i stabilny test albo jawny dłuższy timeout z uzasadnieniem.

### B-190 Przegląd UI aplikacji 2026-11-29 (Web Interface Guidelines) - lista poprawek
- Etykiety: `P2`, `a11y`, `ux`, `mod:panel`, `mod:kursy`, `mod:phishing`, `mod:auth` · Źródło: przegląd właściciela „przejrzyjcie
  dashboard i resztę podstron” (3 przeglądy kodu wg `web-design-guidelines` + zrzuty stron publicznych). Zrobione w PR „podstawy”
  (D-220): fokus z klawiatury, przycisk `sm` 44 px na dotyku, kontrast pigułek, warianty `danger`, „Przejdź do treści”, „…”, teksty
  bez form rodzajowych w logowaniu i rejestracji. Do zrobienia, w kolejnych PR:
- (a) **Zrobione w D-221** (zostaje: wspólny `Modal`, akcje wiersza na telefonie - pkt c). Błędy: aktywacja konta wygląda jak reset hasła (`/reset-password` z maila rejestracji/zaproszenia); `claim-registration` pokazuje
  „Zarejestruj firmę ponownie” przed potwierdzeniem i każe się logować przed ustawieniem hasła; błąd ponownej wysyłki linku w logowaniu w
  zielonej ramce; lista pracowników przy błędzie pokazuje „zespół pusty” i „0 pracowników”, tabela dashboardu „Ładowanie” bez końca
  (stany błędu z „Spróbuj ponownie” w całym panelu); `WelcomeBanner` przy zerze kursów gratuluje ukończenia; komunikat strefy czasowej w
  karcie dołączania; przełącznik `selfJoinEnabled` obiecuje nieistniejącą funkcję, notatka programisty przy strefie; „Wyloguj wszędzie”
  bez potwierdzenia; odmiana liczebników (import, kreator kampanii, wyniki); podwójne „wyślij ponownie”/„usuń” bez blokady.
- (b) **Zrobione w D-222 i D-225.** Strona pracownika: karta „Następna sprawa” na górze, XP do następnego poziomu, jedna lista kursów zamiast dwóch, kolejność na
  telefonie (kurs przed ciekawostkami), bez nieaktywnego „Wystaw certyfikat”, końcowy przycisk modułu nie jako zablokowane „wkrótce”,
  `loading.tsx`/`error.tsx`, osiągnięcia i konto na wspólnym `PageContainer`, polskie podpisy awatarów zgodne z ikonami.
- (c) **Częściowo w D-223** (zostaje: stan list w URL, menu akcji wiersza na telefonie, kontrolki z `components/ui` w oknach, walidacja
  edycji jak przy zaproszeniu). Panel admina: wspólny dostępny `Modal` (pułapka fokusu, powrót fokusu) dla zaproszenia/edycji/importu; akcje w tabeli pracowników
  na telefonie (menu) i fokus po „Usuń”; stan listy w adresie URL (strona, filtr, sortowanie, skrzynka zgłoszeń); KPI dashboardu jako
  linki do przefiltrowanych list, neutralne podpisy zamiast zielonych; jeden widok działów zamiast wykresu i tabeli; ikona pobierania CSV.
- (d) **Zrobione w D-224 i D-225** (zostaje: błędy API przy polach szablonu, przyklejona pierwsza kolumna wyników na telefonie). Phishing: kreator bez cicho wyłączonego „Dalej” (błędy przy polach, „Liczenie odbiorców…”, pusta lista szablonów); osobne kolory
  statusów (zaplanowana/trwa, nieudane = `danger`), czerwony przycisk anulowania; link powrotu do listy; strona `/t` z nagłówkiem poza
  ramką, fokusem i językiem lekcji (też B-145 pkt 2), wysokość ramki na telefonie; brak ostrzeżenia o niezapisanych zmianach w szablonie.
- Akceptacja: każdy punkt zrobiony w PR z testem albo świadomie odrzucony (wpis tutaj).

### B-189 Tytuł karty obracanej na górze (D-211) - wysokość paska na siatce 2×2
- Etykiety: `P3`, `mod:odtwarzacz`, `test` · Źródło: code review D-211 (PR #212)
- Opis: layout-check q10 sprawdza rozmiar tekstu tytułu na przodzie karty (≥ 16 px), ale nie mierzy wysokości paska z tytułem. Przy
  układzie 2×2 (wąskie karty, telefon) dłuższy tytuł zawija się do dwóch wierszy, a pasek zasłania wtedy większą część ilustracji -
  nic tego nie pilnuje. Dodać do q10 pomiar wysokości paska względem przodu karty (np. ≤ 30%) i sprawdzić, czy tytuł nie jest ucięty.
- Akceptacja: q10 mierzy pasek na 2×2 (telefon w pionie i w poziomie) albo świadoma decyzja (wpis tutaj).

### B-188 Ilustracja na cały ekran (D-210) - layout-check wariantu cover i brakujące testy
- Etykiety: `P2`, `mod:odtwarzacz`, `test`, `i18n` · Źródło: code review D-210 (PR #211)
- Opis: (1) layout-check nie ma sekcji dla `illustrationLayout: 'cover'` - ekrany historyjek modułu 4 sprawdzono przy PR ręcznie
  (sekcja `module` i zrzuty), ale nic nie pilnuje stale: panel mieści się w obszarze bloku, tekst ≥ 16 px, ostatni wiersz długiego
  tekstu da się przewinąć i zobaczyć, tak samo w `xx`. Dodać sekcję (np. q8b). (2) Testy jednostkowe: podgląd „Wstecz” na bloku `cover`
  (zwykły slajd z ilustracją, bez panelu), brak układu `fill`, gdy ekran pokazuje wynik poprzedniego quizu, oraz klasy kolorów
  tekstu w `NarrativeBlock` (tytuł i tekst na ciemnym panelu).
- Akceptacja: sekcja layout-check zielona na 8 rozmiarach (też `xx`) i trzy testy w `apps/web`.
- **Stan 2026-11-28 (`fix/wstecz-ilustracja-cover`, D-215):** podgląd „Wstecz” ma teraz układ jak bieżący blok (decyzja właściciela) - test
  jednostkowy `cover` i `feature` w podglądzie oraz layout-check q11 (podgląd `cover` na 6 rozmiarach) zrobione. Otwarte: sekcja `cover`
  dla bieżącego bloku (panel, długi tekst, `xx`), test „brak `fill` przy wyniku quizu”, klasy kolorów `NarrativeBlock`.

### B-187 Karty obracane (D-209) - pseudo-lokalizacja odwrocia i drobne uwagi z review
- Etykiety: `P2`, `mod:odtwarzacz`, `i18n`, `test` · Źródło: code review D-209
- Opis: (1) **przed wersją EN modułu 4:** layout-check q10 mierzy odwrocie tylko po polsku, a sekcja `pseudo` - wyłącznie nieobrócone
  karty. Najdłuższe odwrocie (133 znaki) mieści się na 360×740 dopiero po zagęszczeniu, więc tekst `xx` (+35%) prawie na pewno się
  przepełni (przewija się wtedy wewnątrz przycisku - klawiatura nie przewinie). Dodać q10 w wariancie `xx` (390×844, 360×740) i
  rozwiązanie (np. mniejsza ilustracja / odwrocie na całą wysokość / krótsze teksty EN). (2) Błąd wczytania `cardImage` - dziś ciemny przód
  z ikoną obrotu (podpis widoczny); rozważyć `onError` jak w scenie. (3) Raz obejrzeć obrót na iPhonie (WebKit, `backface-visibility` przy
  `overflow-y: auto` i `border-radius`). (4) Reguła trybu prostego „cel ≥ 44×44” liczy się na prostokątach `x/y/width/height`, które w trybie
  kart służą tylko starszemu odtwarzaczowi - można ją pominąć dla `flipCards`.
- Akceptacja: q10 `xx` zielony na telefonie albo świadoma decyzja (wpis tutaj); pozostałe punkty zrobione albo odrzucone.
- **Stan 2026-11-23 (`fix/187-karty-obracane`):** (1) q10 w `xx` działa na komputerze (1920x1080, 1366x768 - OK); na telefonie
  odwrocie w `xx` się nie mieści (844x390: +49 px; telefony w pionie 390x844, 360x800, 360x740 - niezmierzone, przy węższych kartach
  zapewne gorzej), więc tam q10 `xx` jest wyłączone - **przed wersją EN modułu 4** decyzja: krótsze
  teksty EN kart (orientacyjnie ≤ 100 znaków) albo powiększone odwrocie na telefonie; (2) zrobione - przy błędzie wczytania przód karty
  pokazuje podpis (test); (3) otwarte - obejrzeć na iPhonie (właściciel); (4) zrobione - w trybie `flipCards` reguła celu 44×44 px trybu
  prostego jest pomijana (test w `simple-mode.spec`).

### B-186 Scena ze zdjęciami (D-208) - m9 i dopasowanie tytułów
- Etykiety: `P3`, `test`, `content` · Źródło: code review D-208
- Opis: (1) `layout-check` m9 mierzy tekst dowodów tylko w SVG z `data-evidence`; scena `skutki` modułu 4 to od D-208 WebP z
  `photo-fill.ts`, więc jej klucze (`dane`, `wirus`, `prawo`, `pliki`) wypadają z m9 bez śladu w raporcie. Minimum 16 px pilnuje kompozytor
  na SVG tej samej sceny (te same proporcje). Lepiej: dla WebP z przepisem czytać `data-evidence` z SVG przepisu i mierzyć na WebP w
  przeglądarce. (2) Pozycje tytułów (`tekst-*` w `examples/na-skroty/tablica-skutki*.json`) są przepisane ręcznie ze slotów
  `slot-tytul-N` klocka `photoBoard` - nic tego nie pilnuje (jak w innych scenach modułów 3-4).
- Akceptacja: m9 obejmuje sceny WebP z przepisem albo świadoma rezygnacja (wpis tutaj); test zgodności `tekst-*` ze slotami.

### B-185 Quiz - osiągnięcia za 100% po „Powtórz quiz” (D-207)
- Etykiety: `P3`, `mod:grywalizacja`, `decyzja` · Źródło: D-204/D-207 (znane ograniczenie)
- Opis: po niezaliczonym podejściu gracz widział klucz pytań, a wynik kursu liczy się z ostatniego, zaliczonego podejścia - może więc
  dostać „Sprawa bez skazy” / „Najpierw pytam IT” (100%) i bonus XP za 100% po powtórce. Do decyzji: (a) zostawić; (b) 100% tylko przy
  zaliczeniu za pierwszym razem (`progress.quiz.attempts === 1`); (c) przy powtórce inna kolejność odpowiedzi albo pula pytań.
- Akceptacja: decyzja właściciela i - przy (b)/(c) - zmiana z testem.
- **Rozstrzygnięte 2026-11-23 (właściciel): (a) „z ostatniego”** - wynik i osiągnięcia za 100% z ostatniego, zaliczonego podejścia, bez
  zmian w kodzie. Otwarte zostaje tylko pokazanie liczby podejść w raportach admina (osobne zgłoszenie, gdy będzie potrzeba).

### B-184 Moduł 3 według nagrania (D-203) - lektor i sprzątanie
- Etykiety: `P2`, `mod:kursy`, `content` · Źródło: decyzja właściciela 2026-11-22 (D-203)
- Opis: (1) **lektor** - 9 narracji (głos `komisarz`, teksty w `docs/modules/modul-3-komunikatory-nagranie.md`) po powrocie do płatnego
  planu ElevenLabs, razem z B-183; (2) osierocone źródła poprzedniej wersji (`assets/scenes/pl/{odprawa,odprawa-pion,telefon-oli,telefon-oli-pion,logowanie-zoom}.svg`,
  `scripts/content/scenes/examples/lancuszek/{odprawa*,telefon-oli*,logowanie-zoom}.json`, klocki `chatPhone`/`loginScreen` w `props-lancuszek.ts`,
  testy scen, które ich używają) - usunąć (obiekty w R2 zostają dla starej wersji kursu); (3) liścik komisarza w raporcie („Łańcuszek
  przerwany.”) pasuje do wątku łańcuszka, ale nie do historii Oli - rozważyć nowy przy nagrywaniu lektora.
- Akceptacja: (1) nagrane i `--check` zielony; (2)-(3) zrobione albo świadomie odrzucone (wpis tutaj).
- **Stan 2026-11-23:** (2) zrobione (`chore/sprzatanie-m3-m4`: 5 SVG, 7 plików scen, klocki `chatPhone`/`loginScreen`, wpisy w
  `pseudo-locale.test.ts`, README kompozytora). Zostają (1) lektor i (3) liścik - przy nagrywaniu lektora.
- **Stan 2026-12-03 (D-250):** (1) zrobione - 11 narracji (sceny rozmowy i SMS-a dojdą w kroku 3 D-250) głosem `lektor-siec` zamiast `komisarz` (jeden lektor, D-218), `--check` zielony.
  (3) świadomie zostawione: liścik jest na starej grafice zamknięcia, której odtwarzacz nie pokazuje w module z okładką (`cover`) -
  SUMMARY z `moduleInfo` przechodzi od razu do ekranu końcowego (D-169), więc liścika nikt nie widzi; do usunięcia razem z dawnym ekranem
  zamknięcia (B-163). Zgłoszenie zamknięte.

### B-183 Moduł 4 według nagrania (D-201) - lektor i sprzątanie
- Etykiety: `P2`, `mod:kursy`, `content` · Źródło: decyzja właściciela 2026-11-22 i code review D-201
- Opis: (1) **lektor na nowych ekranach** - 11 narracji (głos `komisarz`, teksty w `docs/modules/modul-4-na-skroty-nagranie.md`) po
  powrocie do płatnego planu ElevenLabs (darmowy odrzuca głos z biblioteki); przy nagraniu: narracja `skutki` („Każdy taki skrót…”) i
  `raport` („bezpieczne narzędzia”) pasują do nowej historii tylko luźno - do przejrzenia; (2) osierocone źródła poprzedniej wersji
  (`assets/scenes/pl/{odprawa,odprawa-pion,biurko-bartka,biurko-bartka-pion}.svg`, `scripts/content/scenes/examples/na-skroty/{odprawa*,biurko-bartka*}.json`,
  klocki biurka w `props-naskroty.ts`, opis w `scripts/content/scenes/README.md`) - usunąć (obiekty w R2 zostają dla starej wersji kursu);
  (3) numeracja „Pytanie N z M” liczy też pytanie `instalowac` przed quizem - rozważyć numerację w ramach quizu; (4) cel modułu „Gdy coś
  poszło nie tak – zgłoś do IT” uczy już tylko zasada 3 w raporcie (pytanie `juz-wklejone` usunięte) - przeformułować cel albo dodać ekran.
- Akceptacja: (1) nagrane i `--check` zielony; (2)-(4) zrobione albo świadomie odrzucone (wpis tutaj).
- **Stan 2026-11-23:** (2) zrobione (`chore/sprzatanie-m3-m4`: 4 SVG, 6 plików scen, klocek `docWindow`, README kompozytora; klocki
  laptopa, okien, ikony i pendrive'a zostają - rysują miniaturę modułu); (3) zrobione w D-207 (numeracja tylko w quizie, `instalowac` bez
  numeru); (4) **świadomie zostawione** - zasada 3 raportu („Coś poszło nie tak? Zgłoś od razu”) uczy tego wprost, a zmiana celów tworzy
  nową wersję kursu bez zmiany treści ekranów. Zostaje (1) lektor.

### B-182 Ilustracja na ekranie monitora (D-200) - uwagi z review
- Etykiety: `P3`, `mod:odtwarzacz`, `test` · Źródło: code review D-200
- Opis: (1) kolumny ilustracji na ekranie monitora (`Illustrated` z `screen`) przełączają się po szerokości OKNA (`sm:`), a sam monitor -
  po rozmiarze kontenera (`@container monitor (max-width: 639px) or (max-height: 419px)`); przy 844x390 i tabletach z wąskim obszarem
  bloku jest karta w ramce z dwiema kolumnami (dziś przechodzi layout-check) - spójniej: kolumny tym samym zapytaniem kontenerowym (klasa
  w `globals.css` obok `.monitor-stage*`); (2) reguła `.monitor-stage-screen > div { gap: 8px }` (zwarte odstępy na telefonie) przy
  ilustracji trafia w opakowanie `illustrated`, a pytanie i odpowiedzi dostają 12 px - rozszerzyć selektor o `[data-testid=illustrated] > div > div`.
- Akceptacja: oba punkty poprawione z zielonym pełnym layout-check (sekcja `monitor` z q7) albo świadomie odrzucone (wpis tutaj).
- **Zrobione 2026-11-23 (`fix/182-ilustracja-monitor`):** (1) klasa `.monitor-illustrated` w `globals.css` z kolumnami i wysokością
  ilustracji po `@container monitor` (ten sam próg co monitor); przy 844x390 karta w ramce ma ilustrację nad pytaniem; (2) selektor zwartych
  odstępów obejmuje blok pytania pod ilustracją. layout-check q7 sprawdza oba punkty (obok siebie / pod spodem, odstęp 8 px).

### B-181 Gazeta do dołu, ilustracje w teczkach, okno pytania (D-195..D-197) - uwagi z review
- Etykiety: `P2`, `mod:odtwarzacz`, `i18n`, `test` · Źródło: code review i security review D-195/D-196/D-197
- Opis: (1) **przed wersją EN modułu 1:** `teczka-incydent.webp` ma wpalone polskie etykiety ikon, a `tabs[].photo` to jeden plik na
  wszystkie języki (`imagePathSchema`, nie `limage`) - podmienić na grafikę bez tekstu albo zrobić pole per język; (2) layout-check nie ma
  przypadków dla strony gazety, okna pytania przy mailu ani pytania na fałszywej stronie (razem z B-177) - dziś pilnują ich tylko zrzuty
  w opisie PR; (3) zdjęcie w teczce bez zarezerwowanego miejsca - tekst przeskakuje po wczytaniu obrazu, a poziome zdjęcie poszerza
  ramkę dopiero po `onLoad` (wymiary w treści/locku albo `aspect-ratio`); ścieżka `ref` (obraz z pamięci podręcznej) bez testu;
  (4) kolory paska okna pytania (`#26305c`, `#6c5ce7`) powtórzone z `EmailAnalysisBlock.tsx` - wspólna zmienna; (5) `<article>` strony
  gazety bez nazwy dostępnej (`aria-labelledby` na nagłówku) - stan sprzed D-195; (6) `packages/content/README.md` mówi „Moduły 1-2 (bez
  pola)” o `locales`, a moduł 1 ma `locales: ["pl"]`.
- Akceptacja: punkt (1) przed bramką EN modułu 1; pozostałe poprawione albo świadomie odrzucone (wpis tutaj).

### B-180 Zdjęcie w teczce, link w czacie, komentarz domeny (D-191..D-193) - uwagi z review
- Etykiety: `P3`, `mod:odtwarzacz`, `mod:kursy`, `test` · Źródło: code review i security review D-191/D-192/D-193
- Opis: (1) zadanie z domeną po wyczerpaniu prób w monitorze pokazuje naraz 3 podpowiedzi, rozwiązanie z wyjaśnieniem i komentarz do
  wyniku (trzy razy o poddomenie) - najwyższy stan bloku na telefonie, bez asercji w layout-check; rozważyć skrócenie
  `solution.explanation` albo wariantu `incorrect`; (2) `chatText` wyróżnia PIERWSZE wystąpienie `link` w wiadomości - przy powtórzonym
  słowie może to być nie to miejsce; gałąź pustego `link` bez testu; (3) w pseudo-języku `xx` `link` przestaje być fragmentem treści i
  wyróżnienie znika (degradacja do tekstu) - layout-check `pseudo` nie ćwiczy wyglądu linku; (4) konwencja dla autorów: w dokumentach
  przesłuchania (INTERROGATION) `link` nie może wyróżniać akurat wiersza obalającego kłamstwo (`refutedBy`) - dopisać przy
  `DOSSIER_DOCUMENT_CLIENT`; (5) test regresji w `apps/api` (`client-view.gating.spec.ts`): TEXT_INPUT_GUIDED z próbami i `done: false`
  nie ma `reaction` w `/start` (treść reakcji bloku `domena` zawiera odpowiedź); (6) testy D-191/D-192 siedzą w `describe` „runda 5”.
- Akceptacja: punkty poprawione albo świadomie odrzucone (wpis tutaj), testy zielone.

### B-179 Treść bloku po zadaniu cytuje odpowiedź wcześniejszego zadania (`/start` wysyła wszystkie bloki naraz)
- Etykiety: `P3`, `mod:kursy`, `security` · Źródło: security review D-190 (stan z `main`, nie regresja)
- Opis: narracja i `prompt` bloku `zaufanie` (moduł 1) zawierają `formularz-online.net`, czyli odpowiedź wcześniejszego zadania `domena`
  (waga 0, ćwiczenie prowadzone; tę samą odpowiedź da się wyliczyć jawną regułą z `domena.markUrl`). `/start` wysyła wszystkie bloki od razu
  (wstrzymywany jest tylko `ANNOTATED_REPLAY`). Dziś akceptowane; gdyby wynik takiego zadania miał się liczyć do raportów, potrzebne
  wstrzymywanie bloku albo reguła walidacji „blok po zadaniu nie cytuje jego `answer.accept`”.
- Akceptacja: decyzja (zostaje / wstrzymywanie / walidacja) zapisana w `docs/decisions.md`.

### B-178 Pytanie na fałszywej stronie (D-190) i układ maila (D-188) - uwagi z review
- Etykiety: `P3`, `mod:odtwarzacz`, `a11y`, `test` · Źródło: code review i security review D-188/D-190
- Opis: (1) `PageQuizBlock` - wynik w `role="status"` montowany razem z treścią, więc czytnik zwykle go nie ogłosi (przy złej odpowiedzi
  ratuje to dymek ostrzeżenia; `FeedbackPanel` regionu nie ma wcale) - ogłaszać przez stały region; (2) radio w wyniku ma `aria-disabled`,
  ale zostaje fokusowalne (zmianę blokuje `onChange`); (3) efekt ostrzeżenia bez warunku `live` - bez znaczenia, dopóki komponent nie
  trafia do podglądu „Wstecz”; (4) brak testu podglądu „Wstecz” pytania na stronie (zwykły slajd, w pasku „Dalej”); (5) `semantics.ts` -
  walidacja `markUrl`/`backgroundScreen` skopiowana z TEXT_INPUT_GUIDED do QUIZ, do wydzielenia; `page.url` dozwolone przy QUIZ, choć adres
  bierze się z `markUrl` (dodać zakaz albo regułę zgodności); brak bramki `schemaVersion` dla nowych pól QUIZ; (6) `EmailAnalysisBlock.tsx` -
  niewcięta zawartość `<div data-testid="email-answers">`, pusty napis klasy `" "`.
- Akceptacja: punkty poprawione albo świadomie odrzucone (wpis tutaj), testy zielone.

### B-177 layout-check bez asercji nowych układów: lista obok maila (D-188), pytanie na fałszywej stronie (D-190)
- Etykiety: `P2`, `mod:odtwarzacz`, `test` · Źródło: code review D-188/D-190
- Opis: sekcja `module` w `scripts/layout-check.mjs` sprawdza bloki `zaproszenie` i `zaufanie` tylko ogólnie (pasek w kadrze, brak
  poziomego przewijania, obrazy). Nic nie pilnuje, że na szerokim ekranie lista odpowiedzi stoi OBOK maila (a na telefonie pod nim) ani że
  pytanie z odpowiedziami mieści się w oknie przeglądarki bez przewijania (1366x650, 360x800). jsdom tego nie policzy.
- Akceptacja: asercje położenia (prostokąty listy i maila; pasek zadania w oknie) w layout-check dla modułu 1.

### B-176 Martwy kod po usunięciu „Zabierz” (D-187)
- Etykiety: `P3`, `mod:odtwarzacz`, `refactor` · Źródło: code review D-187
- Opis: w `SceneHotspotsBlock.tsx` zostały nieużywane: stan i prop `shake` (`void shake` w ZoomContent), gałąź `NOT_EVIDENCE_TOAST` w
  `take` (nieosiągalna - zbieranie tylko dla evidence + note) i CSS `.scene-zoom-shake` w `globals.css`.
- Akceptacja: usunięte, testy zielone.
- **Zrobione 2026-11-23 (`refactor/176-martwy-kod-sceny`):** usunięte `shake`, komunikat „To nie jest dowód…” z regionem `role="status"`,
  `TOAST_MS`, `NOT_EVIDENCE_TOAST` i klasa `.scene-zoom-shake` (klatki `scene-zoom-shake` zostają - używają ich inne animacje);
  `take` bez dowodu po prostu nic nie robi. layout-check `hotspots,zoom-focus,easter,module`: 111 OK.

### B-175 Tablica śledcza (ORDERING) w niskim oknie desktopu - drobny tekst kart
- Etykiety: `P3`, `mod:odtwarzacz` · Źródło: D-187 (layout-check `module`, okno 1366x650 z myszą)
- Opis: ramka odtwarzacza w niskim oknie (laptop 1366x768 z paskami przeglądarki, ok. 1366x650) jest ograniczona wysokością (ok. 1099 px
  szerokości), więc tablica pozioma z D-130 nie ma miejsca na minimalną skalę (tekst kart 14 px) i rysuje się „contain” - tekst kart ok.
  10 px (moduł podglądu dev-modul-1, blok rekonstrukcja; stan sprzed D-185, skala 125% tego nie zmienia). Tablica z notatkami (moduł 1) tego
  nie ma. layout-check (m8) wymaga minimalnej skali dopiero przy obszarze ≥ 1280 px.
- Akceptacja: tablica w niskim oknie z czytelnym tekstem (np. minimalna skala liczona od wysokości z przewijaniem albo układ jak telefon).

### B-174 layout-check `module` modułów 2 i 3 na telefonie w pionie - błędy niewidoczne w domyślnym przebiegu
- Etykiety: `P2`, `mod:odtwarzacz`, `test` · Źródło: D-185 (przebieg `LAYOUT_CHECK_SECTION=module` dla wszystkich modułów)
- Opis: domyślny `node scripts/layout-check.mjs` sprawdza sekcję `module` tylko dla modułu z `LAYOUT_CHECK_MODULE` (domyślnie 1), więc:
  `glos-z-helpdesku` 390x844 - (m11) liścik i pieczęć zamknięcia zasłaniają zasady/podpis (szerokość liściku 94 px, pieczęci 112 px);
  `lancuszek` 360x800 - (m10) scena odprawy za niska (180 px) pod maszyną do pisania. Oba przy dotyku (`pointer: coarse`), więc nie od skali
  125% z D-185 (tylko `pointer: fine`).
- Akceptacja: poprawione oba przypadki; layout-check `module` dla każdego modułu w jednym przebiegu (pętla po `packages/content/modules`).

### B-173 Rozmowa na telefonie ze sceny po wznowieniu nie przewija się na dół (D-184)
- Etykiety: `P3`, `mod:odtwarzacz` · Źródło: code review D-184
- Opis: `PhoneStage` montuje treść ekranu dopiero po pomiarze orientacji, więc efekt autoprzewijania wątku przy montowaniu
  (`DialogueBlock`, pewnie też czat `DOSSIER.phone`) widzi pusty `logRef` i nie przewija; po wznowieniu z kilkoma zadanymi pytaniami wątek
  stoi na górze (przewinie się przy następnej wiadomości). Poprawka: przewinięcie w callback-ref albo zależność efektu od zamontowania wątku.
  `DesktopStage`/`PhoneStage` nie są na liście plików reguły 12 w CLAUDE.md (layout-check przed pushem) - zmiana CLAUDE.md idzie do człowieka.
- Akceptacja: test wznowienia rozmowy na telefonie (wątek przewinięty na dół).

### B-172 Tablica z notatkami - drobne uwagi z review (D-182)
- Etykiety: `P3`, `test`, `mod:odtwarzacz` · Źródło: code review D-182
- Opis:
  - testy `NotesBoard` nie obejmują:
    - upuszczenia poza kartką (powrót pod tablicę), `pointercancel` i utraty przechwycenia;
    - `disabled`;
    - wariantu pionowego i listy na niskim ekranie;
    - `prefers-reduced-motion`;
    - wyniku bez `correctOrder`;
  - na telefonie brak autoprzewijania listy kartek przy przeciąganiu (klik działa jako alternatywa);
  - `NotesBoard.tsx` nie jest na liście plików reguły 12 w CLAUDE.md (layout-check przed pushem) - zmiana CLAUDE.md idzie do człowieka;
  - przy błędzie wczytania tła tablica zostaje z proporcjami zastępczymi (kartki czytelne, bez grafiki);
  - ogłoszenie wyniku obu tablic (`NotesBoard`, `OrderingBlock`) siedzi w regionie `role="status"` montowanym od razu z treścią (wynik ma
    nowy `key`) - czytniki mogą go nie ogłosić; wspólne rozwiązanie: region trwały ponad `key` albo wypełnienie po montowaniu;
  - Escape w trakcie przeciągania w Safari (macOS) nie działa - `pointerdown` nie daje fokusu przyciskowi; brak histerezy progu
    700 px między tablicą a listą.
- Akceptacja: testy dopisane, reguła 12 obejmuje `NotesBoard.tsx`.

### B-171 Narracja pięciu scen przejścia modułu 1 (D-179)
- Etykiety: `P2`, `treść`, `mod:kursy` · Źródło: D-179 (limit ElevenLabs wyczerpany 2026-11-19; decyzja właściciela: wypuścić bez nagrań)
- Opis: sceny `biuro-pawla`, `pulpit`, `biuro-pawla-2`, `telefon`, `biuro-pawla-3` mają tylko podpowiedź (`tip`), bez głosu lektora -
  pozostałe bloki modułu mają narrację.
- Akceptacja: po odnowieniu limitu ElevenLabs dodać `narration.text` (np. tekst dzisiejszego `tip`, a `tip` skrócić do polecenia
  „Kliknij …”), wygenerować `npm run tts --prefix scripts/content -- wyludzone-haslo --storage r2 --yes`, `--check` zielone.

### B-170 Ten sam `blockId` pod tym samym indeksem w nowej wersji przechodzi sprawdzenie nieaktualnej karty (D-177)
- Etykiety: `P3`, `security`, `mod:szkolenia` · Źródło: security review D-177
- Opis: `/progress` odrzuca zapis (409), gdy `blockId` widzianego bloku nie zgadza się z przypiętą wersją. Jeśli nowa wersja ma pod tym samym
  indeksem blok o tym samym id (np. poprawiony tekst), karta otwarta na starszej treści przejdzie sprawdzenie i odpowiedź zostanie oceniona
  na nowej treści bloku (to samo `/check`, `/explore`, `/attempt` - szukają po `blockId`). Gracz psuje tylko własny wynik.
- Akceptacja: odcisk wersji (np. `version.id` albo skrót treści bloku) w żądaniach zapisu i porównanie z przypiętą wersją; test e2e.

### B-169 Niestabilny test web: zadanie tekstowe w `CoursePlayer.exploratory.test.tsx`
- Etykiety: `P3`, `test`, `mod:odtwarzacz` · Źródło: CI PR #176 (2026-11-19)
- Opis: „zadanie tekstowe: próby idą na /attempt, a "Dalej" po rozstrzygnięciu zapisuje postęp…” raz padło na CI (`expected "spy" to be
  called 2 times, but got 1 times`, ~1 s), przeszło po ponownym uruchomieniu bez zmian kodu - zależność od czasu (waitFor/timery).
- Akceptacja: test deterministyczny (czekanie na konkretne wywołanie `/progress`, fałszywe timery albo `findBy*`), 20 przebiegów z rzędu zielone.

### B-168 Obraz web: usuwać też `packages/content/dev-modules` (D-175)
- Etykiety: `P2`, `security`, `infra` · Źródło: code review D-175
- Opis: `apps/web/Dockerfile` (etap builder kopiuje cały `packages/content`) robi `rm -rf packages/content/modules` jako drugą warstwę
  obrony przed treścią z kluczem odpowiedzi w obrazie, ale `dev-modules` zostaje. Od D-175 `dev-modules/dev-modul-1` to pełna treść
  szkoleniowa (dawny moduł 1, z kluczem odpowiedzi). Pierwsza warstwa działa (strony `.dev.*` nie są budowane bez `NEXT_PUBLIC_DEV_HARNESS`,
  `check-no-secrets-in-bundle.mjs` skanuje standalone).
- Akceptacja: `RUN rm -rf packages/content/modules packages/content/dev-modules` + komentarz w Dockerfile; zmiana Dockerfile - merge przez
  człowieka (safe-merge jej nie przepuszcza).

### B-167 Martwe klocki trofeów w kompozytorze po przejściu odznak na WebP (D-174)
- Etykiety: `P3`, `tech-debt`, `mod:grywalizacja` · Źródło: D-174
- Opis: odznaki to od D-174 grafiki WebP z generatora. W kompozytorze zostały klocki `trophyBadge`/`trophyHelpdesk` (`props-odprawa.ts`,
  `props-helpdesk.ts`), `trophy-labels.ts` i `trophy-files.ts` (używane jeszcze przez `cli.ts`) oraz ich testy - bez żadnego źródła sceny.
  Pole `lockedIcon` z API i pliki „-zablokowane” w katalogu bazy (`badges.lockedIcon`) nie są już używane przez karty.
- Akceptacja: klocki trofeów i ich testy usunięte (z liczbą klocków w `odprawa.test.ts`), `cli.ts` bez `trophy-files.ts`; przy najbliższej
  migracji odznak (B-165) decyzja, czy `lockedIcon` zostaje w API.

### B-166 Miniatury SVG z kompozytora po przejściu na WebP (D-173)
- Etykiety: `P3`, `docs`, `mod:szkolenia` · Źródło: code review D-173
- Opis: wszystkie moduły mają miniaturę WebP (grafiki z generatora), a `docs/content/MODULE-PLAYBOOK.md` (układ katalogów, sekcja
  „Miniatura”) dalej opisuje `miniatura-<slug>.svg` z kompozytora. Pliki `assets/miniatura-{glos-z-helpdesku,lancuszek,na-skroty}.svg` i
  ich źródła `scripts/content/scenes/examples/*/miniatura-*.json` są nieużywane. Moduł 5 ma pionowy start 9:16 (768×1360), reszta 4:5
  (1080×1350).
- Akceptacja: playbook opisuje miniaturę i okładki jako WebP z generatora (rozmiary, kadr pod okno ekranu startu, `--assets`); nieużywane
  SVG i ich źródła usunięte (po sprawdzeniu testów kompozytora); opcjonalnie start modułu 5 w 4:5.

### B-165 Stare nazwy modułów w tekstach odznak w bazie (zapas)
- Etykiety: `P3`, `tech-debt`, `mod:grywalizacja` · Źródło: D-170, D-172, code review
- Opis: gracz widzi teksty odznak z `achievement-texts.ts` - te mają nowe nazwy modułów 1 i 2 (D-172, bez migracji). Kolumny `badges`
  (migracje `20260928200000_achievements`, `20260929200100_module2_achievements`) i `seed-badges.ts` mają jeszcze stare nazwy - to tylko
  zapas dla kodów spoza mapy, gracz ich nie widzi.
- Akceptacja: przy najbliższej migracji odznak (nowe odznaki m3-m5 albo zmiana warunków bez dowodów - decyzja właściciela 2026-11-19)
  wyrównać teksty w bazie i `seed-badges.ts` z `achievement-texts.ts`; opcjonalnie test, że warunki modułów zawierają tytuł z module.json.
  Od D-174/D-176 dochodzą: warunki „Sprawa bez skazy” i „Pełny zapis” bez dowodów, „Ciekawski detektyw” - „na służbowym pulpicie”
  zamiast „na pulpicie Anny”.

### B-164 Ręczne skrypty e2e modułów po szablonie (D-163 - D-169)
- Etykiety: `P3`, `test`, `mod:odtwarzacz` · Źródło: code review D-169
- **Status: zrobione (D-180)**:
  - `e2e-module-01.mjs` napisany od nowa pod 15 bloków;
  - `e2e-module-02..04.mjs` i smoke `e2e-module.mjs` mają ekran startu, ekran końca i nie używają licznika ani notatnika;
  - `screenshot-module.mjs` uruchamia skrypty e2e z `E2E_SHOTS_DIR`.

  Wszystkie przeszły lokalnie na 1366x768 i 390x844. Uwaga o `dev-modul-1` była nieścisła: źródło
  `scenes/examples/dev-modul-1/pulpit.json` istnieje i build daje dokładnie `pulpit.da6538de.svg`. Jak pozostałe sceny
  `dev-modul-1`, ten plik SVG nie leży w repo, tylko w magazynie, i da się go odtworzyć ze źródła.
- Opis: `scripts/e2e-module-01.mjs` … `e2e-module-04.mjs` (ręczne, poza CI) przechodzą moduł starym przepływem: czekają na scenę startową
  bez ekranu startu, na ekran podsumowania (`case-evidence`, lista zasad, „Zakończ sprawę”) i raport w teczce (`case-closed`). Z danymi modułu
  (zawsze na produkcji) jest teraz ekran startu (D-163), podsumowanie zamyka się samo (D-169), a wynik to ekran końca (D-165).
- Akceptacja: skrypty klikają Start na ekranie startu, po ostatnim bloku czekają na `/progress` z COMPLETED i sprawdzają `module-end`
  (pieczątka, kafelki, zasady); dowody - z odpowiedzi serwera albo usunięte razem z etapem 2 (B-163).
- Od D-176 moduł 1 ma nową treść („Webinar”, 11 bloków: teczka, biuro Pawła, mail, czat, domena, Tak/Nie, rozmowa, tablica, raport,
  gazeta, zasady) - `scripts/e2e-module-01.mjs`, `docs/e2e-module-01.md` i kroki `scripts/screenshot-module.mjs` opisują jeszcze dawną
  treść (Anna, bank) i trzeba je przepisać pod nowe id bloków.
- Od D-179 moduł 1 ma 15 bloków (dodane `pulpit`, `biuro-pawla-2`, `telefon`, `biuro-pawla-3`; sceny przejścia kończą się drzwiami).
  `scripts/e2e-module-01.mjs` zakłada jeszcze 10 bloków (linia ~115). Przy okazji: `dev-modules/dev-modul-1` odwołuje się do
  opublikowanego `assets/wyludzone-haslo/scenes/pulpit.da6538de.svg`, którego źródło usunięto w D-179 - dać mu własne źródło sceny
  (np. kopię `scenes/examples/dev-modul-1/pulpit.json` budowaną do `dev-modul-1`), żeby zasób dało się odtworzyć.

### B-163 Sprzątanie po D-162 razem z usunięciem dowodów (etap 2)
- Etykiety: `P2`, `refactor`, `mod:odtwarzacz` · Źródło: code review D-162
- Opis: D-162 usunęło z odtwarzacza Notatnik i licznik dowodów, ale mechanika dowodów zostaje do etapu 2 (decyzja właściciela: dowody
  całkowicie). Do usunięcia/zmiany wtedy: `flyEvidence` (lib/motion.ts - bez celu `[data-evidence-target]` nic nie robi), `EvidenceCounter`,
  `NotesPanel`/`TaskList`/`DistinctionList`, `.player-compact-label` w globals.css, warstwy `'transcript' | 'notebook' | 'fullscreen'` w
  overlay-stack (używane już tylko w testach), test pominięty `it.skip` (wyróżnienie easter egga w notatniku), test lotu w
  `CoursePlayer.exploratory.test.tsx` (przechodzi zawsze), oraz komunikaty dla gracza o notatniku („Trafił do notatnika”, „(w notatniku)” -
  hints.tsx, DossierBlock, InterrogationBlock, OsintBlock, SceneHotspotsBlock) - te ostatnie wg decyzji właściciela przy D-162.
- Akceptacja: brak kodu i tekstów o notatniku/dowodach w odtwarzaczu; pokrycie zadań karty sprawy po zapisie w tej sesji przeniesione na
  widoczne miejsce (karta sprawy).

### B-162 E2E `/check` dla wielokrotnego wyboru (QUIZ `multiple`)
- Etykiety: `P3`, `test`, `mod:szkolenia` · Źródło: security review D-158
- Opis: ocenę wielokrotnego wyboru pokrywają testy jednostkowe (`simple-mode.spec.ts`, `check-block.dto.spec.ts`), ale nie e2e przez HTTP.
  Dopisanie bloku do wspólnej fixtury `simpleModule()` przesunęłoby twarde `blockIndex` w istniejących e2e (CLAUDE.md, reguła 9).
- Akceptacja: e2e na osobnej, małej fixturze z blokiem `multiple` (bez zmiany `simpleModule`/`fullModule`): trafienie, wynik z pierwszej
  próby, 400 dla `{ option, options }` naraz, duplikatów i zbioru już sprawdzonego, izolacja A/B.

### B-161 Półpauza w stałych tekstach kodu bez automatycznej kontroli
- Etykiety: `P3`, `test`, `mod:web` · Źródło: code review B-159
- Opis: walidator obejmuje tylko treść modułów (D-154). Teksty w `apps/web` poprawione ręcznie; nowy tekst z „ - ” przejdzie CI.
- Akceptacja: test albo reguła lint dla tekstów widocznych dla gracza, bez fałszywych alarmów na komentarzach i wyrażeniach.

### B-160 Layout-check: element z fokusem klawiatury nad dolnym paskiem odtwarzacza
- **Status: zrobione** (zamknięte decyzją właściciela 2026-10-30): „Kontynuuj” usunięty celowo (D-106), nie ma regresji dla graczy.
- Etykiety: `P3`, `test`, `mod:kursy` · Źródło: code review B-152
- Opis: pomiar z `e2e-registration.mjs` usunięty razem z przyciskiem „Kontynuuj”. `scroll-padding-bottom` na obszarze treści (`PlayerStage.tsx`) sprawdza dziś tylko
  jsdom na zamockowanych wymiarach (`CoursePlayer.exploratory.test.tsx`), a komentarz w kodzie opisuje błąd zależny od przeglądarki (Chromium na telefonie).
- Akceptacja: przypadek w `layout-check`: fokus klawiatury na elemencie przy dole obszaru treści na 390×844, dół elementu nie niżej niż góra `player-bottombar`.

### B-159 Reguła półpauzy: testy i drobne po D-154
- **Status: zrobione** (2026-10-30). Stałych tekstów kodu nadal nie pilnuje automat - B-161.
- Etykiety: `P3`, `test`, `mod:kursy` · Źródło: code review D-154. Stałe teksty, ramka easter egga i testy pudeł zrobione w D-155.
- Opis: (1) test reguły walidatora jest w `simple-mode.spec.ts`, a dotyczy wszystkich modułów; brakuje przypadku pól pomijanych (`regex`,
  `accept`). (2) Krok `framed` w `e2e-module-04.mjs` nie wyklucza drzwi, inaczej niż m13 (dziś m4 nie ma drzwi; krok jest fail-closed).
  (3) Półpauzy w stałych tekstach kodu nic nie pilnuje (walidator obejmuje tylko treść modułów); asercje ma tylko OSINT, a `CourseCatalog.tsx:47`
  (katalog, poza odtwarzaczem) nadal ma „ - ”. (4) Po 2 pudłach na pulpicie i szybkim „Wróć” komunikat żyje jeszcze do 5 s, choć scena
  główna nie ma ramek.
- Akceptacja: test reguły w pliku specyfikacji walidatora, z przypadkiem `regex`/`accept`; `framed` bez drzwi; asercje półpauzy w testach
  bloków; `CourseCatalog.tsx` poprawiony.

### B-158 Pudła liczone osobno w każdym widoku sceny (scena główna i pulpit)
- **Status: zrobione** (D-155)
- Etykiety: `P1`, `mod:kursy` · Źródło: code review D-154, decyzja właściciela 2026-10-30. **Następny punkt po #145, przed B-155.**
- Opis: dziś (D-154) pudła liczy tylko scena główna; gracz, który utknie na pulpicie (m1, m2), nie dostanie tam ramek, dopóki nie wyjdzie
  i nie spudłuje dwa razy na scenie głównej.
- Akceptacja: osobny licznik pudeł dla sceny głównej i pulpitu; ramki pokazują się w widoku, w którym gracz spudłował 2 razy; test e2e
  dla m1 lub m2, także dwa pudła na scenie głównej w prawdziwej przeglądarce (dziś odsłanianie sprawdza tylko jsdom; sprawdzić
  `pointer-events` warstw `.scene-pan-hint` i `.scene-pan-edge`); D-154 zaktualizowana.

### B-157 Layout-check `pseudo`: stany bloku po interakcji w `xx`
- Etykiety: `P3`, `test`, `i18n` · Źródło: code review D-143
- Opis: sekcja `pseudo` (D-143) sprawdza tylko stan początkowy bloku. Teksty po interakcji - zdanie po odpowiedzi i werdykcie
  (QUIZ, SWIPE_SORT), karta hotspotu i bottom sheet, kolejne wiadomości rozmowy, zbliżenia, podpowiedź po 2 błędach - w `xx` nie są
  sprawdzane, a tam najczęściej coś się nie mieści. Znane ograniczenia kontroli: prostokąty linii (nie glify), tylko węzły z `~`
  (ucięty początek „[” tekstu podzielonego na kilka węzłów umknie), przewijany przodek wyłącza dalszą kontrolę w osi; (x1) wymaga
  tekstu w bloku (blok wyłącznie z grafiką padnie fałszywie).
- Akceptacja: sekcja przechodzi główne interakcje każdego typu bloku (wzór: sekcja `prosty` - odpowiedzi /check podstawione z treści)
  i sprawdza w każdym stanie te same warunki (x1-x3); wynik w opisie PR modułu 4.

### B-156 Sloty za ciasne na pseudo-lokalizację `xx` w grafikach modułu 3 i trofeum „Pierwsza sprawa zamknięta”
- Etykiety: `P2`, `content`, `i18n` · Źródło: D-143 (pierwszy przebieg `scripts/content/scenes/pseudo-locale.test.ts`, 2026-10-21)
- Opis: sceny opublikowane przed D-143 mają slot, w który tekst o ~35% dłuższy nie wchodzi nawet przy minimum (lista `KNOWN_TOO_TIGHT`
  w teście; pierwszy błąd każdej sceny): trofeum `osiagniecie-pierwsza-sprawa` (`stampLabel` medalu, 164×42), `lancuszek/logowanie-zoom`
  (`tekst-adres`, 480×60), `lancuszek/odprawa` (`tekst-naglowek`, 290×58), `lancuszek/zamkniecie-pieczec` (`text`, 340×162),
  `lancuszek/zamkniecie-raport-pion` (`evidence`, 208×50), `lancuszek/zamkniecie-raport` (`signature`, 204×62). Po poprawce pierwszego
  slotu sceny może wyjść następny. Poprawka slotu zmienia też grafikę PL: przebudowa, publikacja assetów (`--assets --storage r2`),
  nowa wersja kursu (content-import), a dla trofeum - plik w `apps/web/public/achievements/pl/`.
- **Stan 2026-11-23:** `lancuszek/logowanie-zoom` i `lancuszek/odprawa` odpadły razem z poprzednią wersją modułu 3 (B-184), trofeum już
  przechodzi; w `KNOWN_TOO_TIGHT` zostały `lancuszek/zamkniecie-pieczec` i `lancuszek/zamkniecie-raport`.
- Akceptacja: `KNOWN_TOO_TIGHT` pusta, sceny w `xx` przechodzą; tekst PL bez skracania (decyzja właściciela 2026-10-16); m3 wygląda
  w PL jak dotąd albo lepiej (zrzuty 390×844 i desktop do przeglądu właściciela); `--assets --check` zielone.

### B-155 Grafiki zdobytych tajnych osiągnięć publiczne pod przewidywalną nazwą
- **Status: zrobione** (D-156)
- Etykiety: `P3`, `security`, `mod:gamifikacja` · Źródło: security review D-146
- Opis: `apps/web/public/achievements/{pl,en}/osiagniecie-ciekawski-detektyw.svg` i `…-off-the-record.svg` są dostępne bez logowania pod
  nazwą, którą da się zgadnąć (stan sprzed D-146, teraz dwa pliki zamiast jednego). D-111 chroni odpowiedzi API, nie zasoby statyczne -
  ryzyko: spoiler, nie wyciek danych klienta.
- Decyzja właściciela (2026-10-19): to spoiler, nie dziura bezpieczeństwa. Nazwy plików grafik tajnych osiągnięć z hashem treści (jak
  inne assety), bez blokowania dostępu. Niski priorytet - po module 4.
- Akceptacja: grafiki tajnych osiągnięć pod nazwą z hashem treści; API podaje nową nazwę; stara, przewidywalna nazwa nie istnieje.

### B-154 Easter egg modułu 1: „Nowe osiągnięcie: Curious Detective” z treści modułu, nie w języku szkoleń
- Etykiety: `P3`, `content`, `mod:kursy` · Źródło: D-146 (osiągnięcia w języku szkoleń)
- Opis: okienko easter egga pulpitu Anny (`PopupsEasterEgg`) i wyróżnienie w notatniku biorą nazwę osiągnięcia z treści modułu 1
  (`module.json`), nie z API - po D-146 polski gracz widzi tam „Curious Detective”, a na profilu „Ciekawski detektyw”. To samo dla
  „Off the Record” w module 2 (wyróżnienie w notatniku). Zmiana treści = nowa wersja kursu i content-import.
- Decyzja właściciela (2026-10-19): przy najbliższej zmianie treści m1 (i tak będzie nowa wersja kursu), nie osobny content-import.
- Akceptacja: etykiety w treści modułów 1-2 zgodne z nazwami PL z D-146 (albo pobierane z tej samej mapy); e2e modułów sprawdzają nową
  etykietę.

### B-153 Ekran zamknięcia po awansie: „Poziom {nowy}” z paskiem od nowa, nie „Poziom {stary}” z paskiem do 100%
- Etykiety: `P2`, `ux`, `mod:gamifikacja` · Źródło: przegląd zrzutów poprawek m3 przez właściciela 2026-10-19 (desktop: obok siebie
  „Awans na poziom 2!” i „Poziom 1” z paskiem) · Plan: osobny PR zaraz po #134
- Opis: zgodne z dzisiejszym projektem (fix/course-finish-flow, D-089/B-116), nie przypadkowy błąd webu: API zwraca `previousLevel` i
  `levelProgressBefore/AfterPercent` w SKALI POZIOMU SPRZED nagrody (przy awansie `After` przycięty do 100), a `LevelProgress` w
  `CaseClosedScreen.tsx` celowo podpisuje pasek „Poziom {previousLevel}”. Postępu w nowym poziomie API nie zwraca - wzór poziomu jest
  tylko w apps/api (`level.util.ts`), więc web nie może go policzyć sam.
- Akceptacja: API (`CourseCompletionResult` / `CourseProgressResponseDto`) dodaje postęp w nowym poziomie (np. `levelProgressNewPercent`,
  ten sam wzór); po awansie ekran pokazuje „Poziom {newLevel}” i pasek od 0 do postępu w nowym poziomie (bez awansu - jak dziś);
  reduced-motion bez animacji; test jednostkowy API (granica progu, przeskok o 2 poziomy) i webu (awans / bez awansu); e2e modułu z
  awansem sprawdza etykietę.
- Status: zrobione (gałąź `fix/153-poziom-po-awansie`) - `levelProgressNewPercent` w `CourseCompletionResult` i odpowiedzi `/progress`,
  `LevelProgress` po awansie „Poziom {newLevel}” od 0; bez pola (starsze API przy wdrożeniu) - jak dotąd; e2e modułu 1 sprawdza etykietę i wartość.

### B-152 `scripts/e2e-registration.mjs` - nieaktualna sekcja zrzutów odtwarzacza (`data-testid="caption"`)
- **Status: zrobione** (2026-10-30): dotyczyło tylko skryptu, nie rejestracji na produkcji; cały skrypt zielony na buildach produkcyjnych web i API (84 kroki; API w trybie `NODE_ENV=development`, bo tylko tak działa atrapa DNS i tryb maili w logu). Zaktualizowana też część „śledztwo” (D-129, D-130).
- Etykiety: `P3`, `test`, `mod:kursy` · Źródło: poprawki m3 (D-145), przebieg w przeglądarce pl-PL 2026-10-19
- Opis: cała ścieżka rejestracji przechodzi (formularz → hasło → DNS → panel → ustawienia → odtwarzacz z nonce), ale końcowa sekcja zrzutów
  czeka na `getByTestId('caption')`, którego odtwarzacz nie ma od ramki 16:9 (`6bbf35a`), i na `section[aria-label="Narracja"]` - skrypt
  nie jest w CI, więc zestarzał się niezauważony. Przy okazji naprawiony w D-145: `getByRole('switch')` trafiał w dwa przełączniki
  (doszedł ranking organizacji) - teraz po nazwie „Pozwól pracownikom dołączać”.
- Akceptacja: sekcja zrzutów na bieżących elementach paska lektora (np. `player-bottombar` i przycisk odtwarzania narracji), cały skrypt
  zielony lokalnie (`npx dotenv -e .env -- node scripts/e2e-registration.mjs` po `next build`).

### B-151 `scripts/e2e-module-01.mjs` - blok 8 (TEXT_INPUT_GUIDED) raz z nieaktywnym „Sprawdź” na buildzie produkcyjnym
- Etykiety: `P3`, `test`, `mod:kursy` · Źródło: weryfikacja #131 na buildzie produkcyjnym (`E2E_WEB_MODE=start`, 2026-10-16)
- Opis: pierwszy przebieg m1 na desktopie (1280x720) utknął na „Ostatnie pytanie”: `fill` domeny wykonany, a przycisk „Sprawdź” został
  nieaktywny przez 30 s (pole kontrolowane bez wartości w stanie Reacta). Powtórka bez zmian w kodzie: 84/84 OK; 390x844 też zielone.
  Podejrzenie (niepotwierdzone): `fill` trafił w pole przed hydracją po przejściu bloku - w `next dev` wolniejsza kompilacja to maskuje.
- Akceptacja: przed kliknięciem skrypt czeka, aż „Sprawdź” będzie aktywny (albo ponawia `fill`, gdy wartość nie dotarła); 3 przebiegi
  `E2E_WEB_MODE=start` z rzędu zielone. Jeśli powtórzy się u użytkownika (ręcznie) - osobny błąd odtwarzacza, nie testu.

### ~~B-150 Wznowienie kursu (D-142) sprawdzone na buildzie produkcyjnym; e2e `next start` i asercja żądań RSC~~ - ROZWIĄZANE (D-142, D-144)
- Rozwiązanie: tryb `E2E_WEB_MODE=start`, asercja pełnego żądania RSC i walidacja `E2E_VIEWPORT` w #131; m1-m3 × desktop/390x844 zielone na
  buildzie produkcyjnym; przy okazji znaleziony i naprawiony błąd wylogowania przez prefetch (#133, D-144). Właściciel potwierdził na
  produkcji 2026-10-16: logowanie pracownika i klik w logo bez wylogowania, X → „Kontynuuj naukę” wznawia w miejscu przerwania.
- Etykiety: `P2`, `test`, `mod:kursy` · Źródło: code review fix/resume-po-wyjsciu (D-142)
- Opis: scenariusze wznowienia w `scripts/e2e-module-0{1,2,3}.mjs` uruchamiają `next dev`, a pamięć routera klienta i prefetch linków
  (`Kontynuuj naukę`) działają inaczej w buildzie produkcyjnym - poprawka `staleTimes.dynamic = 0` dotyczy właśnie tej pamięci. Liczba
  żądań RSC strony odtwarzacza przy powrocie jest tylko wypisywana, nie sprawdzana; `E2E_VIEWPORT` nie jest walidowany (`abc` → NaN).
- Akceptacja: tryb `E2E_WEB_MODE=start` (`next build` + `next start`) w skryptach e2e modułów; X → „Kontynuuj naukę” i X → „Wstecz” zielone
  na buildzie produkcyjnym (albo ręcznie na środowisku testowym, wynik w PR); asercja `rsc.length >= 1`; błędny `E2E_VIEWPORT` = błąd skryptu.

### B-149 `loading.tsx` dla cięższych stron po `staleTimes.dynamic = 0` (D-142)
- Etykiety: `P3`, `ux`, `mod:web` · Źródło: code review fix/resume-po-wyjsciu (D-142)
- Opis: od D-142 każda nawigacja linkiem do strony dynamicznej (cały apps/web - root layout `force-dynamic`) to pełny render serwera
  (layout + zapytania API strony); aplikacja nie ma `loading.tsx`, więc na wolnym łączu klik w link chwilę „wisi” bez sygnału.
- Akceptacja: `loading.tsx` (szkielet w tokenach UI) co najmniej dla dashboardu, kampanii i listy kursów; bez przewijania i z reduced-motion.

### B-148 `FitText` `wholeWords` bez użycia po usunięciu warstwy tekstu (D-137)
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: code review i18n-4 (D-137)
- Opis: opcja `wholeWords` w `FitText` (`apps/web/.../blocks/BriefingScene.tsx`) powstała dla `TextLayer` (D-128); po i18n-4 używa jej tylko
  `FitText.test.tsx`.
- Akceptacja: usunąć opcję razem z testem albo użyć jej w nakładkach dynamicznych (odprawa, raport), jeśli tam potrzebne jest zawijanie z
  twardym minimum.

### B-147 `course_versions.locales` jako NOT NULL (D-133)
- Etykiety: `P3`, `tech-debt`, `mod:kursy`, `migration` · Źródło: decyzja właściciela 2026-10-07 (doprecyzowania do i18n-3)
- Opis: kolumna `course_versions.locales` (migracja `20261007120000_content_locale`) ma `DEFAULT {pl}`, ale dopuszcza NULL - kod i tak
  traktuje brak jako `['pl']`.
- Akceptacja: osobna migracja (MERGE RĘCZNY): uzupełnienie NULL na `{pl}` i `SET NOT NULL`, `schema.prisma` bez `?`, test zapisu wersji bez
  `locales` w module.

### B-146 Faza EN treści: nagrania narracji EN i podgląd EN w harnessie (D-134)
- Etykiety: `P3`, `i18n`, `mod:kursy` · Źródło: code review i18n-2 (D-134), świadomie poza zakresem
- Opis: (1) potok TTS (`scripts/content` `tts`) generuje i sprawdza (`--check`) nagrania tylko po polsku - walidator wymaga narracji EN w
  module z `locales: ['pl','en']`, ale nagrań EN nie ma kto wygenerować (głosy EN w `voices.json`, klucz locka `@en` jak w `--assets`);
  (2) harness odtwarzacza (`/dev/player-harness`) i `layout-check` czytają treść bez wyboru języka treści (`localeUi` przełącza tylko
  plakietkę) - grafik EN nie da się obejrzeć ani sprawdzić layoutem; (3) z security review i18n-2: `localizedFieldPaths` nie schodzi do
  `ZodRecord`/`ZodLazy`/`ZodIntersection` - pole wielojęzyczne w takim schemacie zapisane zwykłym stringiem nie dostałoby błędu „brak
  języka” (dziś żadne takie pole nie istnieje; `{ pl }` bez `en` łapie `missingTranslations`).
- Akceptacja: (1) `tts` dla każdego języka z `locales`, `--check` wykrywa brak nagrania EN; (2) parametr `locale=` w harnessie
  (`toClientBlock` z tym językiem) i przypadek EN w `layout-check`, gdy pierwszy moduł będzie miał grafiki EN; (3) test po `BLOCK_SCHEMAS`,
  który wywala się na nieobsłużonym typie złożonym zawierającym `localized()`.
- **Stan 2026-11-28 (`feat/146-tts-en`, D-212):** (1) zrobione - `tts` nagrywa każdy język obecny w narracji (klucz `@en`, `language` we
  wpisie locka), `--check` zgłasza brak i nieaktualne nagranie EN; poza zakresem zostają nagrania przyznań (`challengeLine`) w EN.
  (2) i (3) otwarte - (2) potrzebne przed wersją EN modułu 5 (layout-check tekstów EN w quizie).
- **Stan 2026-11-28 (`feat/146-harness-en`, D-214):** (2) zrobione - `?locale=en` w harnessie (treść rozwinięta do języka jak w API),
  layout-check: pytania modułu 5 po angielsku na 6 rozmiarach (z kontrolą, że pytanie jest naprawdę po angielsku), ekran startu i końca EN.
  Moduł 5 ma `locales: ["pl", "en"]`. Otwarte: (3) i nagrania przyznań EN (`challengeLine`).

### B-134 Easter egg na ekranie monitora: czytelność na telefonie (D-116) - ZROBIONE (D-117: na telefonie okienka po jednym)
- Etykiety: `P3`, `ux`, `mod:kursy` · Źródło: autopilot, `fix/telefon-sceny-pion`
- Opis: okienka w granicach ekranu monitora (≤ 60% jego szerokości, skala w dół) mają na telefonie tekst 9-11 px (844×390: 9,1 px;
  390×844: 10,8 px), poniżej zasady 15 px (D-099/D-103). Krzyżyk ma pole trafienia ≥ 44 px.
- Akceptacja: decyzja właściciela - np. szersze okienka na małym ekranie, jedno okienko naraz na telefonie albo pełny ekran przy
  easter eggu; potem próg `EASTER_SCREEN_MIN_FONT` w layout-check z powrotem na 15.

## F. Symulacje phishingowe i zgłoszenia

### B-050 Alert SUPER_ADMIN: odbiorcy spoza zweryfikowanej domeny
- Etykiety: `P2`, `security`, `mod:phishing` · Źródło: `docs/phishing-simulations.md` „Znane ograniczenia”
- Opis: sygnał nadużycia (wysyłka z naszej domeny do osób trzecich), gdy >20% odbiorców kampanii to adresy spoza domeny organizacji.
- Akceptacja: alert i test progu.

### B-051 Dopracowane limity wysyłki symulacji
- Etykiety: `P2`, `security`, `mod:phishing` · Źródło: `docs/phishing-simulations.md`
- Opis: poza limitem dobowym (2 × licencje): per kampania, per godzinę, reputacja domeny.
- Akceptacja: limity z testami; decyzja o wartościach.

### B-052 Alert audytowy różnicowania wyników małych grup
- Etykiety: `P3`, `security`, `mod:phishing`, `mod:zgloszenia` · Źródło: `docs/phishing-simulations.md`, checklista prywatności
- Opis: gdy w ciągu 7 dni powstają wielokrotne, zbliżone widoki pozwalające odjąć małą grupę (ryzyko rezydualne zaakceptowane w D-021).
- Akceptacja: alert audytowy i test.

### B-053 Powiadomienia o zgłoszeniach: kolejka per organizacja
- Etykiety: `P3`, `tech-debt`, `mod:zgloszenia` · Źródło: `docs/phishing-simulations.md`, D-026
- Opis: zamiast pętli co 5 minut po wszystkich organizacjach - kolejka opóźniona uruchamiana przy zgłoszeniu (wzorzec `phishing/campaigns`).
- Akceptacja: mniejsze opóźnienie maila, brak skanowania organizacji bez zgłoszeń, testy izolacji i idempotencji.

### B-054 Ekran kierownika działu (v2)
- Etykiety: `P3`, `feature`, `decision-needed`, `mod:zgloszenia` · Źródło: `docs/phishing-simulations.md`
- Opis: API kierownika jest gotowe i przetestowane, osobny ekran to backlog v2.
- Akceptacja: decyzja i projekt ekranu (bez tematu i nadawcy, D-023).

## G. Import i zaproszenia

### B-060 Domena organizacji-właściciela nie jest blokowana przy przejęciu przez rejestrację
- Etykiety: `P3`, `security`, `mod:import`, `mod:rejestracja` · Źródło: przegląd bezpieczeństwa (niska waga)
- Opis: w `claimRegistration` sprawdzenie zweryfikowanej domeny organizacji-właściciela nie blokuje wiersza domeny (`FOR SHARE`); okno ułamka sekundy,
  skutek to jedno zaproszenie do ponownej wysyłki.
- Akceptacja: `FOR SHARE` na wierszu domeny albo warunek w samym zapisie; test wyścigu.

### B-061 Sprzątanie wygasłych potwierdzeń rejestracji bez skanu wszystkich organizacji PENDING
- Etykiety: `P3`, `tech-debt`, `mod:rejestracja` · Źródło: przegląd (koszt `purgeExpiredClaims`)
- Opis: po zawężeniu do organizacji starszych niż 24 h nadal skanujemy je transakcja po transakcji (filtr po relacji poza RLS nie działa).
- Akceptacja: znacznik na `organizations` (np. „ma oczekujący wpis”) albo inne tanie kryterium; benchmark przy tysiącach organizacji PENDING.

### B-062 Wyścig limitu dobowego zaproszeń: ręczne vs kolejka
- Etykiety: `P3`, `tech-debt`, `mod:import` · Źródło: przegląd bezpieczeństwa
- Opis: `assertInviteQuota` (ręczne zaproszenia) nie bierze blokady `import-invites:<org>`, więc bieg joba i ręczne zaproszenie mogą przekroczyć 300 o kilka.
- Akceptacja: wspólna blokada albo świadomie udokumentowane przybliżenie.

### B-063 Nieaktualne liczniki w podsumowaniu importu po przeniesieniu wierszy do `EXISTING`
- Etykiety: `P3`, `bug`, `mod:import` · Źródło: przegląd
- Opis: `validCount`/`existingCount` partii nie są aktualizowane przy potwierdzeniu, gdy konto pojawiło się po podglądzie.
- Akceptacja: liczniki zgodne z wierszami po potwierdzeniu, test.

### B-064 Job zaproszeń nie sprawdza statusu organizacji
- Etykiety: `P3`, `tech-debt`, `mod:import` · Źródło: przegląd
- Opis: po zawieszeniu lub zmianie statusu organizacji kolejka nadal wysyła zaproszenia.
- Akceptacja: warunek statusu w jobie (jeśli taki stan istnieje) i test.

### B-065 Szacowana data zakończenia importu uwzględniająca zaproszenia ręczne
- Etykiety: `P3`, `feature`, `mod:import` · Źródło: `docs/user-import.md`
- Opis: ETA zakłada stały limit i brak innych zaproszeń w organizacji.
- Akceptacja: lepsze przybliżenie albo jawny opis w UI.

### B-066 Adresy e-mail odbiorców w logach `EmailService`
- Etykiety: `P2`, `security`, `mod:ci` · Źródło: przegląd bezpieczeństwa (RODO)
- Opis: `logger.error` zapisuje adres odbiorcy i fragment odpowiedzi dostawcy; to dane osobowe w logach aplikacyjnych.
- Akceptacja: logowanie wyłącznie kodu/szablonu i identyfikatorów, test na brak adresu w logu.

### B-067 Niezgodność długości kolumn `pending_admin_claims.legalVersion` (64) i `legal_acceptances.version` (40)
- Etykiety: `P3`, `bug`, `mod:db` · Źródło: wykryte testem atomowości
- Opis: wersja dokumentów dłuższa niż 40 znaków przeszłaby zapis wpisu, a padła przy tworzeniu zgód.
- Akceptacja: wyrównanie długości (migracja) albo walidacja przy zapisie wpisu.

### B-068 `README` opisuje wygasanie niepotwierdzonych kont jako „do rozważenia”
- **Status: zrobione** (razem z B-019)
- Etykiety: `P3`, `docs` · Źródło: README „Moduł e-mail / Backlog”
- Opis: wygasanie jest zrobione (organizacje PENDING po 14 dniach, zaproszenia po 30 dniach, wpisy potwierdzeń po 24 h).
- Akceptacja: wpis README zaktualizowany; patrz B-019.

## D. Silnik szkoleń (scen) - odłożone i następne kroki

### B-069 Certyfikat ukończenia szkolenia (następne zadanie po silniku scen)
- **Status: zrobione** (2026-11-30, D-234; 2026-12-01 zmienione w D-236 na certyfikat za całą ścieżkę szkoleń): PDF (imię i nazwisko,
  ścieżka z listą kursów, łączny czas, data, organizacja, numer; bez wyniku), wystawienie przy pierwszym pobraniu, publiczna weryfikacja
  `/certyfikat/<kod>` z pełnym imieniem i nazwiskiem i informacją o utracie ważności. Odłożone: B-195.
- Etykiety: `P1`, `feature`, `decision-needed`, `mod:kursy` · Źródło: decyzja właściciela produktu 2026-09-21 (D-051)
- Opis: certyfikat jest potrzebny do kwalifikacji „usługa szkoleniowa” (decyzja podatkowa); dziś nie ma go w produkcie (SUMMARY w silniku scen pokazuje raport z
  notatek i wynik, bez certyfikatu). To kolejne zadanie zaraz po silniku scen (PR 1-4).
- Akceptacja: decyzja o treści i danych na certyfikacie (imię i nazwisko, kurs, wersja treści, data, wynik, numer), generowanie i pobieranie (PDF), weryfikacja
  autentyczności (numer/link), dane osobowe w `docs/legal/privacy-policy-checklist.md`, RLS i test izolacji A/B, blok SUMMARY z linkiem do certyfikatu.

### B-070 Przeniesienie pracownika będącego w trakcie kursu na nowszą wersję treści
- Etykiety: `P3`, `feature`, `decision-needed`, `mod:kursy` · Źródło: D-051
- Opis: przypisanie zostaje na wersji, na której się zaczęło (niemutowalne `course_versions`). Brakuje operacji świadomego przeniesienia (np. gdy stara wersja ma
  błąd merytoryczny) z mapowaniem po `blockId`.
- Akceptacja: decyzja (kto, kiedy, co z wynikiem), operacja w panelu administracyjnym (B-031) z podglądem skutków, testy A/B.

### B-072 Złożony klucz obcy `(courseId, courseVersionId)` w `course_assignments`
- Etykiety: `P3`, `tech-debt`, `security`, `mod:kursy`, `mod:db` · Źródło: przegląd bezpieczeństwa silnika scen (D-051)
- Opis: FK wskazuje tylko `course_versions.id`, więc spójność wersji z kursem przypisania pilnuje wyłącznie kod (`resolveVersion`). Dziś nie ma ścieżki ataku.
- Akceptacja: złożony FK (jak dla tenantowych kluczy użytkownika), migracja z odpowiednim `@@unique` na `course_versions(courseId, id)`, test.

### B-073 Testy współbieżności `/progress` oraz `/start` równolegle z `/attempt`
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: przegląd bezpieczeństwa silnika scen (D-051)
- Opis: pokryte są równoległe `/attempt` (limit prób) i równoległe `/start` (wersja 1), brak równoległych zapisów postępu ani mieszanki start/attempt.
- Akceptacja: testy e2e (`app.listen(0)`, `Promise.allSettled`): jeden zwycięzca zapisu bloku (409 dla reszty), brak podwójnego XP, spójny stan po mieszance.

### B-074 Migracja na Node 22 (Dockerfile'e, CI, reguła 9) - osobny PR
- Etykiety: `P2`, `tech-debt`, `ops`, `mod:ci` · Źródło: `docs/decisions.md` D-052
- Opis: obrazy (`node:20-alpine`) i CI (`node-version: 20`) działają na Node 20, przez co `re2` jest przypięte do 1.21.5 (nowsze wymagają Node >=22 i nie
  mają prebuilda `linux-musl` pod Node 20). Migracja odblokowuje aktualne `re2` i inne zależności z wymaganiem Node >=22 (np. nowsze `node-gyp`).
- Akceptacja: Dockerfile'e API i web oraz joby CI na Node 22 (LTS), replika CI z reguły 9 w CLAUDE.md (`node:22`), zielone testy i e2e, podniesione `re2`
  (usunięty pin z D-052), zaktualizowane `docs/onboarding.md` i README (wersja Node).

### B-075 Awatary: tylko presety albo własny upload (zamiast dowolnego URL)
- **Status: zrobione** (D-067): API przyjmuje wyłącznie presety, migracja wyczyściła awatary z zewnętrznych adresów do NULL, a własne
  zdjęcie wgrywa się przez `POST /users/me/avatar/image` (obraz kodowany od nowa: 256×256 WebP bez EXIF, w bazie z RLS, serwowany przez
  nasz origin). Testy: `avatar-image.spec.ts`, e2e avatara w `gamification.e2e-spec.ts` (w tym izolacja A/B), testy tras BFF i UI.
- Etykiety: `P2`, `security`, `feature`, `decision-needed`, `mod:web` · Źródło: D-053 (CSP), decyzja właściciela 2026-09-21
- Opis: awatar z dowolnego adresu `https` (`<img src={avatarUrl}>`) nie mieści się w `img-src 'self' data: <CONTENT_BASE_URL>` (CSP z D-053), więc obrazek
  się nie załaduje; do czasu decyzji UI pokazuje inicjały (fallback przy błędzie ładowania). Nie poszerzamy `img-src` o `https:`.
- Akceptacja: decyzja (tylko presety albo własny upload do zasobów z `CONTENT_BASE_URL`), walidacja w API (odrzucenie zewnętrznych URL-i), migracja
  istniejących awatarów z URL-a (na preset/inicjały), test A/B, zaktualizowana sekcja avatara w ustawieniach konta (`AvatarSettings`).

### B-076 Migracja istniejących bloków VIDEO na zasoby z `CONTENT_BASE_URL`
- Etykiety: `P2`, `tech-debt`, `mod:kursy` · Źródło: D-053 (CSP), decyzja właściciela 2026-09-21
- Opis: `<video src>` z dowolnego hosta jest blokowany przez `media-src 'self' <CONTENT_BASE_URL>`. Nowe bloki VIDEO używają ścieżki względnej z
  `CONTENT_BASE_URL`; stare bloki z zewnętrznym adresem `https` dostają w odtwarzaczu link „Otwórz wideo” (`target="_blank"`, `rel="noopener noreferrer"`,
  tylko `https`).
- Akceptacja: lista istniejących kursów z zewnętrznym wideo, wgranie plików do zasobów (R2), nowa wersja kursu z ścieżkami względnymi (wersje niemutowalne,
  D-051), usunięcie linku zastępczego po migracji.

### B-077 Menu główne na wąskich ekranach (hamburger)
- Etykiety: `P2`, `feature`, `mod:web` · Źródło: zrzuty odtwarzacza (PR 2), decyzja właściciela 2026-09-21
- Opis: pozycje menu w `Topbar` nie mieszczą się na 390 px (np. „Zesp” ucięte). Tymczasowo: menu przewijane poziomo wewnątrz paska, a w odtwarzaczu szkolenia
  tryb skupienia (`focusMode`) ukrywa pozycje menu na telefonie (zostaje logo, „Zgłoś” i avatar).
- Akceptacja: menu zwijane w przycisk „hamburger” na wąskich ekranach (dostępne z klawiatury i czytników, fokus w panelu, zamykanie Escape), test na
  390 px bez przewijania poziomego strony, aktualizacja `Topbar.test.tsx`; po wdrożeniu usunięcie obejścia `focusMode` albo zostawienie go jako opcji skupienia.

### B-078 Narracja elementów bloków eksploracyjnych (hotspot, odpowiedź w dialogu)
- Etykiety: `P2`, `feature`, `mod:web` · Źródło: PR 2 (commit 4), D-054
- Opis: schemat pozwala na osobną narrację dla punktu sceny (`hotspots[].narration`) i odpowiedzi postaci (`questions[].answerNarration`); komponenty
  bloków (`SceneHotspotsBlock`, `DialogueBlock`) na razie pokazują wyłącznie tekst, a nagranie całego bloku gra w dolnym pasku jak dotąd.
- Akceptacja: odtwarzanie nagrania po wybraniu elementu (z poszanowaniem przełącznika „Lektor”, jedno nagranie naraz, zatrzymanie przy zmianie
  elementu/bloku), napisy jak w `NarrationPlayer`, testy jednostkowe; dopiero po dostarczeniu plików audio (PR 3).

### B-081 Login CSRF i limity na publicznych trasach BFF
- Etykiety: `P2`, `security`, `mod:web` · Źródło: audyt tras BFF (fix/bff-same-origin), decyzja właściciela 2026-09-21; lista tras publicznych: `PUBLIC` w `apps/web/src/app/api/mutating-routes-csrf.test.ts`
- Opis: trasy bez sesji (`auth/login`, `auth/register`, `auth/forgot-password`, `auth/reset-password`, `auth/verify-email`, `auth/claim-registration`, `auth/resend-verification`, `demo-request`, `t/[token]/view|submit`) nie mają sesji do nadużycia przez CSRF, ale zostają: login CSRF (wymuszenie logowania na cudze konto), spam i limity (throttling po stronie API vs BFF), ocena, które trasy mają wymagać własnego `Origin`, a które muszą działać z zewnątrz (`t/*` to publiczne linki symulacji).
- Akceptacja: decyzja per trasa, testy, po pilocie. Uwaga z przeglądu: `auth/register`, `auth/forgot-password`, `auth/resend-verification` i `demo-request` można wykorzystać do wysyłania maili na cudzy adres (mail-bombing), więc limity w API są częścią tej oceny; `auth/login` podlega login CSRF. Ciasteczko sesji ma `SameSite=Lax` (`apps/web/src/lib/auth-cookies.ts`).

### B-082 Audio podpowiedzi przez API po odblokowaniu (podpisany URL)
- Etykiety: `P3`, `feature`, `security`, `mod:kursy` · Źródło: PR 3 (przegląd bezpieczeństwa commitu 4), decyzja właściciela 2026-09-22
- Opis: podpowiedzi (`hints[].narration`) to pola `secret`, a audio i napisy idą do PUBLICZNEGO magazynu (R2/`CONTENT_BASE_URL`), więc dziś podpowiedzi
  nie mają nagrań (zostają tekstowe; `scripts/content` odmawia audio dla pól `secret` i pilnuje tego testem wiążącym `NARRATION_PATHS` z `FIELD_CLASSIFICATION`).
- Akceptacja: nagrania podpowiedzi w prywatnym prefiksie/bucketcie, wydawane przez API dopiero po odblokowaniu podpowiedzi (podpisany URL o krótkiej
  ważności, z zachowaniem `maxAttempts`), test, że przed odblokowaniem żaden URL ani skrót nagrania nie jest znany klientowi; potem zdjęcie wyjątku TEXT_ONLY.

### B-083 Zapisy potoku audio nie są transakcyjne; maskowanie zakodowanych form sekretów
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: PR 3 (przegląd bezpieczeństwa commitu 4, N4 i N5)
- Opis: (1) kolejność zapisów `module.json` -> `audio.lock.json` -> manifest nie jest transakcją (przerwanie po pierwszym zapisie zostawia moduł bez locka;
  samonaprawialne kolejnym przebiegiem z cache, `--check` to wykrywa; zapisy pojedynczych plików są atomowe, bez fsync). (2) `redactSecrets` maskuje tylko
  dosłowne wartości sekretów (nie formy URL-encoded ani base64) i pomija wartości krótsze niż 6 znaków. (3) Przy niepełnej parze nagranie + sidecar (przerwany
  przebieg, odrzucony sidecar) potok nadpisuje nagranie pod tym samym, niemutowalnym kluczem (`immutable`), a MP3 z ElevenLabs nie jest deterministyczne:
  klient albo CDN ze starą kopią może mieć audio niezgodne z nowymi czasami napisów.
- Akceptacja: zapis pary module+lock jako jedna operacja (albo lock najpierw z oznaczeniem „w toku”), maskowanie także zakodowanych form; przy odrzuconym
  sidecarze nowy klucz (np. z licznikiem regeneracji w skrócie) zamiast nadpisania; test.

### B-084 Lint SVG (scripts/content) parserem XML zamiast regexów na surowym tekście
- Etykiety: `P3`, `tech-debt`, `security`, `mod:kursy` · Źródło: PR 3 (przegląd bezpieczeństwa commitu 5), decyzja właściciela 2026-09-22
- Opis: `svg-lint.ts` sprawdza SVG regexami na tekście (obrona w głąb - klient renderuje SVG wyłącznie przez `<img>`, silnik szkoleń pkt 4;
  druga linia to CSP/`X-Content-Type-Options` na `content.unfooly.com`, docs/content-pipeline.md). Regexy po przeglądzie łapią znane obejścia
  (prefiks przestrzeni nazw `<x:script>`, numeryczne encje `&#106;avascript:`, złe kodowanie UTF-16 zamiast UTF-8 - odrzucane osobno w
  `assets.ts` przed lintem), ale nie są parserem: komentarz XML rozcinający nazwę tagu, `CDATA`, UTF-7 bez BOM, animacja SMIL zmieniająca
  `href`/`xlink:href` w czasie (`<animate attributeName="href" to="...">`, `<set>`, `<animateMotion>` - `hrefsOf()` sprawdza tylko atrybuty
  statyczne na otwierającym tagu) i inne sztuczki XML mogą wciąż ominąć dopasowanie. Ryzyko dziś ograniczone: treść tworzy wyłącznie zaufany
  operator (D-058), a CSP `sandbox` na `content.unfooly.com` blokuje taki fetch niezależnie od tego, czy adres był statyczny czy z SMIL.
- Akceptacja: lint na drzewie XML (np. `fast-xml-parser` w trybie XML) sprawdzający local-name elementu/atrybutu po rozwiązaniu namespace,
  zamiast dopasowań tekstowych; przed rozszerzeniem autorstwa treści poza operatora (temat wraca też w D-058 pkt 5a).

### B-085 Lokalna replika CI dla e2e API nie działa (kontenery ci-pg/ci-redis bez publikacji portów)
- Etykiety: `P2`, `tech-debt`, `mod:kursy` · Źródło: PR 4, naprawa CI po commitcie schematu v4 (2026-09-22)
- Opis: `docker ps` na maszynie deweloperskiej pokazuje kontenery `ci-pg`/`ci-redis` (Postgres 16, Redis 7), ale bez opublikowanych
  portów na hosta (`5432/tcp`, `6379/tcp` bez `0.0.0.0:...->`), więc `npm run test:e2e --workspace=apps/api` z `.env.test`
  (`DATABASE_URL` na `localhost:5432`) nie może się połączyć. Efekt uboczny: po błędzie połączenia w `beforeAll` Jest wisiał
  ponad godzinę zamiast zakończyć się szybko (`--runInBand`, nieudane `app.listen`, brak `--forceExit`) - trzeba było ręcznie
  zabić proces `node`. CLAUDE.md reguła 9 opisuje replikę CI jako "kontener `node:20` z `--cpus=2`, Postgres 16 i Redis 7 w
  Dockerze" - dziś nie da się jej uruchomić z gotowych kontenerów bez ręcznej konfiguracji sieci/portów.
- Akceptacja: kontenery `ci-pg`/`ci-redis` publikują porty na hosta (albo dokumentacja/skrypt uruchamia `test:e2e` wewnątrz
  tej samej sieci Dockera co te kontenery, np. przez `docker compose run`), żeby pełny `npm run test:e2e --workspace=apps/api`
  dało się uruchomić lokalnie przed pushem, bez polegania wyłącznie na CI. Rozważyć też timeout/`--forceExit` w `test:e2e`,
  żeby błąd połączenia z bazą kończył się szybko, a nie wielogodzinnym zawieszeniem.
- **Podpunkt (2026-09-24, code review PR #36 `fix/hotspot-stacking-order`):** produkcyjny bug hotspotu "karteczka"
  przysłoniętego przez "monitor" (naprawiony w tym PR - `hotspotStackZIndex`, z-index odwrotnie proporcjonalny do
  powierzchni) to DOKŁADNIE ten rodzaj regresji, którego jsdom (testy jednostkowe) nie wykrywa - brak realnego
  layoutu/hit-testingu po współrzędnych. Prawdziwą przeglądarkę ma `scripts/e2e-module-01.mjs` (Playwright, którego
  domyślny `.click()` odrzuca klik na element zasłonięty innym - złapałby ten błąd), ale skryptu nie dało się dotąd
  uruchomić lokalnie z powodu tego zgłoszenia. Gdy B-085 się rozwiąże: dopisać do `e2e-module-01.mjs` (albo osobnego
  testu wizualnego) scenariusz kliknięcia w "karteczkę" na scenie ze scrollem pod lepkim dolnym paskiem
  "Wstecz/Dalej" (viewport mobilny) - regresja z-index/`isolate` (patrz `docs/decisions.md` D-073 pkt 5) inaczej
  może wrócić niezauważona.

### B-086 Media w hotspotach (audio/obraz/dokument) sceny z punktami - CZĘŚCIOWO ROZWIĄZANE (D-071, schemat)
- Etykiety: `P3`, `feature`, `mod:kursy` · Źródło: PR 4, decyzja właściciela 2026-09-22 (nie implementować teraz); podjęte:
  `feat/hotspot-media`, decyzja właściciela 2026-09-23 (D-071)
- Opis: dziś karta punktu sceny (`SCENE_HOTSPOTS`) ma tylko tekst (`hotspot.content`). Potrzebne rozszerzenie o
  `hotspots[].media: { kind: 'audio', audioUrl, transcript } | { kind: 'image', src, alt } | { kind: 'document', title, lines[] }`:
  audio jako karta z WŁASNYM odtwarzaczem (np. poczta głosowa atakującego, inny głos niż narrator), obraz/dokument jako
  podgląd na pełnym ekranie (wydruk, mail na ekranie monitora). Rozszerza mechanizm dowodów/notatnika z B-078 (ta sama
  karta, nowy typ zawartości). D-071 dorzuciła do zakresu (decyzja właściciela przy planowaniu tego PR): `action: 'next'`
  ("drzwi" - kończy blok jak "Dalej") i `media.kind: 'scene'` (zagnieżdżona mini-scena, max 1 poziom, dowody z niej LICZĄ
  SIĘ do bloku, id spłaszczone) - **`hotspot.nextScene` jako osobna nawigacja i `voiceId` per narracja świadomie
  ODRZUCONE** na rzecz prostszego kształtu (voiceId nie jest dziś potrzebny: zmiana głosu idzie przez
  `ELEVENLABS_VOICE_ID` + regenerację; audio hotspotu to zwykły plik `--assets`, nie przechodzi przez TTS).
- Akceptacja: ~~schemat (`packages/content`) z polem `media` sklasyfikowanym w `FIELD_CLASSIFICATION`~~ **ZROBIONE**
  (D-071, `feat/hotspot-media`: `hotspots[].media`, `hotspots[].action`, zagnieżdżona scena, `FIELD_CLASSIFICATION`,
  `V4_FEATURES`). ~~`apps/api`'s `evaluate.ts`/`client-view.ts` liczące spłaszczone id~~ **ZROBIONE** (`flattenHotspots`,
  dzielona z walidacją modułu - `evaluate.ts` waliduje `visited`/`noted` i "wymagane elementy" na spłaszczonej liście,
  `client-view.ts` liczy `evidenceSummary` i rozwiązuje notatki tak samo; `apps/api/test/course-engine.e2e-spec.ts`
  zaktualizowany ręcznie, bez lokalnego uruchomienia - B-085). WCIĄŻ DO ZROBIENIA (ta sama gałąź, kolejne commity):
  komponent `SceneHotspotsBlock` renderujący każdy wariant + nawigację "Dalej" dla `action:'next'`, `scripts/content
  --assets` dla mp3, treść modułu 1 (nowe grafiki od właściciela).

### B-087 ~~`subtitle`/`level`/`objectives` (metadane modułu) giną przy imporcie~~ - ROZWIĄZANE (D-065)
- Etykiety: `P3`, `feature`, `mod:kursy` · Źródło: PR 4 commit 3 (moduł „Sprawa: wyłudzone hasło”), D-061 pkt 1
- **Rozwiązane** hotfixem `fix/imported-course-visibility` (D-065, `Course.subtitle`/`level`/`objectives`, migracja
  `20260922180000_course_catalog`, `content-import.ts`'s `courseData` je teraz kopiuje) - powstało przy okazji katalogu
  kursów (`GET /courses/catalog`), który potrzebował tych pól do karty. Nadal NIE są pokazywane na `CourseCard.tsx`
  ani `SummaryBlock.tsx` (Biblioteka/SUMMARY) - tylko w nowym widoku Katalogu (`CourseCatalog.tsx`, tylko
  `subtitle`, bez `level`/`objectives` w UI). Ewentualne pokazanie ich też w Bibliotece/SUMMARY to osobne, mniejsze
  zadanie (dane już są w bazie i DTO, brakuje tylko renderu).

### B-089 Panel przypisań dla ORG_ADMIN - przypisz kurs wybranym osobom/działowi/całej organizacji
- Etykiety: `P1`, `feature`, `mod:kursy` · Źródło: D-065 (hotfix `fix/imported-course-visibility`), zgłoszone przez
  właściciela produktu przy tym samym hotfixie
- Opis: po D-065 pracownik może SAM dodać sobie nieobowiązkowy kurs z katalogu (`POST /courses/:id/self-assign`), ale
  wciąż nie ma żadnego sposobu, żeby `ORG_ADMIN` przypisał kurs komuś INNEMU - jedyny twórca `CourseAssignment` poza
  self-assign to `TrackingService.assignFollowUpCourse` (automatyczne, po symulacji phishingowej, jeden pracownik na
  raz). To jest funkcja SPRZEDAŻOWA (szkolenia obowiązkowe dla wybranych osób/działu/całej firmy), nie dodatek -
  priorytet P1, przed publicznym startem.
- Akceptacja: `ORG_ADMIN` wybiera kurs z katalogu i grupę odbiorców (osoba/dział/cała organizacja), ustawia
  `mandatory` (domyślnie z `course.mandatory` - D-065 pkt 4) i `dueDate`; endpoint tworzy `CourseAssignment` masowo w
  JEDNEJ organizacji (żaden nowy wyjątek od Zasady nr 1); test izolacji A/B; UI w panelu admina.

### B-090 `--check --remote` dla narracji (audio) - dziś tylko `--assets` ma prawdziwą weryfikację magazynu
- Etykiety: `P3`, `tech-debt`, `mod:import` · Źródło: D-068 (świadome zawężenie zakresu, "Mały PR"), code review
- Opis: D-068 dodał `--check --remote` (HEAD w prawdziwym magazynie, nie tylko porównanie lokalnego pliku z
  `assets.lock.json`) WYŁĄCZNIE dla `--assets`; `parseArguments` w `tts.ts` jawnie odrzuca `--remote` bez `--assets`
  błędem "dziś wspierane wyłącznie razem z --assets", żeby nie dawać fałszywego poczucia sprawdzenia magazynu.
  `runPipeline`'s `checkOffline` (`pipeline.ts`, narracja/audio) ma DOKŁADNIE tę samą lukę co `--assets --check` miało
  przed D-068 - `audio.lock.json` może "kłamać" (opisywać publikację, której magazyn faktycznie nie potwierdza) i
  `--check` narracji tego nie wykryje.
- Akceptacja: `checkOffline` w `pipeline.ts` dostaje ten sam parametr `store: ObjectStore | null` co `checkAssets`
  (HEAD każdego wpisu `audio.lock.json`/sidecara, gdy `store` nie jest `null`); `parseArguments` zdejmuje warunek
  "wyłącznie z --assets"; testy analogiczne do `assets.test.ts`'s `describe('--check --remote...')`.

### ~~B-091 "Rozpocznij od nowa" - powtórka własnego, ukończonego/nieobowiązkowego przypisania~~ - ROZWIĄZANE (D-069)
- Etykiety: `P2`, `feature`, `mod:kursy` · Źródło: zgłoszone przez właściciela produktu przy okazji ręcznego resetu
  przypisania modułu 1 (SQL na VPS), D-065
- Opis: dziś jedyny sposób przejść kurs jeszcze raz to ręczny `DELETE` przypisania w bazie - potrzebny przycisk na
  ekranie wyniku ukończonego kursu (WŁASNE przypisanie, tylko gdy `mandatory: false` LUB status `COMPLETED` - nie
  dla trwającego obowiązkowego, tego przypisania nie wolno przerwać w trakcie). Ma ARCHIWIZOWAĆ stare przypisanie
  (nie kasować - zostaje w historii do raportów compliance/dashboardu), nie tworzyć go od zera przez `DELETE`, i
  przypiąć NAJNOWSZĄ wersję kursu (kurs mógł się zmienić od pierwszego podejścia). Do zrobienia razem z B-089 (oba
  dotykają tworzenia `CourseAssignment` poza self-assign, sensowne zaprojektować wspólnie).
- **Uwaga projektowa (sprawdzone w kodzie przy okazji SQL-a wyżej):** `GamificationService.awardCourseCompletion`
  NIE wie nic o `courseId` - każde ukończenie kursu (w tym POWTÓRZONE) dolicza `COURSE_COMPLETION_XP` (+ ewentualny
  bonus za 100%) PONOWNIE do `User.xp`. Odznaki (`UserBadge`, `@@unique([userId, badgeId])`) są bezpieczne
  (`tryUnlockBadge` łapie naruszenie unikalności i cicho pomija - zero duplikatów, zero podwójnego XP z odznaki), ale
  sama flaga ukończenia kursu NIE jest odznaką i XP z samego ukończenia zawsze się dolicza. Decyzja do podjęcia razem
  z tym zadaniem: czy "Rozpocznij od nowa" ma dawać XP ponownie (jak dziś przy ręcznym resetowaniu w bazie), czy
  archiwizowane/powtórzone przypisanie ma być wykluczone z przyznawania XP (wymaga oznaczenia przypisania jako
  "powtórka" i sprawdzenia tego w `awardCourseCompletion`, którego dziś nie ma).
- Akceptacja: przycisk widoczny wyłącznie dla WŁASNEGO przypisania z `mandatory: false` lub status `COMPLETED`;
  stare przypisanie trafia do archiwum (nowe pole/status, nie `DELETE` - historia dla raportów zostaje); nowe
  przypisanie wskazuje NAJNOWSZĄ `CourseVersion` kursu; test izolacji A/B; jawna decyzja produktowa o XP (patrz
  uwaga projektowa wyżej) zapisana w `docs/decisions.md` przed implementacją.
- **Rozwiązane (D-069, gałąź `feat/course-restart`):** zakres zawężony przez właściciela produktu do WYŁĄCZNIE
  `status: COMPLETED` (bez wariantu "nieukończony, nieobowiązkowy" z opisu wyżej - trwającego przypisania, nawet
  nieobowiązkowego, restart nie przerywa). Decyzja o XP (uwaga projektowa wyżej): "jak dziś przy ręcznym
  resetowaniu w bazie" - restart NIE wyklucza powtórzonego ukończenia z przyznawania XP (żadne nowe oznaczenie
  "powtórka" w `awardCourseCompletion`); to świadomie zaakceptowany, udokumentowany w D-069 kompromis, nie
  przeoczenie.

### B-092 `scripts/content/src/tts.test.ts` - test "--assets --check --remote bez konfiguracji" kruchy względem lokalnego `.env.local`
- Etykiety: `P3`, `tech-debt`, `mod:import` · Źródło: code review PR `feat/player-polish` (D-070)
- Opis: test zakłada BRAK konfiguracji R2 (`R2_ENDPOINT` itd.) w środowisku, żeby dostać oczekiwany komunikat błędu z
  nazwami brakujących zmiennych; u developera z prawdziwym, skonfigurowanym `.env.local` (potrzebnym do realnych
  przebiegów `scripts/content` z ElevenLabs/R2) test dostaje inny błąd ("Brak pliku module.json") i failuje - nie z
  powodu regresji w kodzie, tylko dlatego że sekret akurat jest obecny lokalnie. Sieć w testach jest i tak
  zablokowana na poziomie `vitest.setup.ts` (D-060), więc nic realnie się nie łączy - to czysto kwestia tego, co
  test widzi jako "skonfigurowane".
- Akceptacja: test jawnie przesłania `R2_*` pustymi/nieprawidłowymi wartościami (albo w inny sposób symuluje "brak
  konfiguracji" niezależnie od realnego `.env.local` na dysku developera), zamiast polegać na nieobecności sekretu.
- **Podpunkt (2026-09-24, znalezione przy aktualizacji `scripts/e2e-module-01.mjs`/`screenshot-module.mjs`/
  `e2e-registration.mjs` po feedbacku z produkcji PR #32):** `scripts/e2e-registration.mjs` (linie ~526-568, blok
  SCENE_HOTSPOTS/DIALOGUE fixtury "śledztwo") klika/sprawdza przycisk `Kontynuuj` - wygląda na pozostałość sprzed
  D-070 ("jeden Dalej" w pasku powłoki zamiast osobnego przycisku ukończenia w bloku). Nie sprawdzone, czy skrypt
  faktycznie dziś przechodzi (lokalny Postgres/Redis nie działają - ten sam powód, dla którego żaden z tych trzech
  skryptów nie został uruchomiony przy tamtej aktualizacji), więc nie wiadomo, czy to martwy kod, czy realna regresja
  od D-070. Nie naprawione w tamtym PR - poza jego zakresem (feedback dotyczył wyłącznie SCENE_HOTSPOTS/EMAIL_ANALYSIS
  w module 1, nie tej fixtury).

### B-093 `--assets` może zdesynchronizować `module.json` i `assets.lock.json` (dwa osobne zapisy, nie jedna operacja)
- Etykiety: `P2`, `bug`, `mod:import` · Źródło: znalezione przy publikacji `biuro-anny.svg` (PR `feat/hotspot-media`,
  feedback z produkcji po PR #32) - `--assets --check` zgłosił `"biuro-anny#image: pole w module.json nie wskazuje
  na opublikowany zasob z assets.lock.json."` mimo że `assets.lock.json` miał poprawny, świeżo opublikowany wpis.
- Opis: `runAssetsPipeline` (`scripts/content/src/assets.ts`) na końcu przebiegu zapisuje `module.json` i
  `assets.lock.json` DWOMA OSOBNYMI `writeIfChanged` (`io.ts`), nie jedną operacją - mimo że mają reprezentować
  jeden spójny stan publikacji (D-068: `assets.lock.json` to źródło prawdy WYŁĄCZNIE po potwierdzonym zapisie w
  magazynie). Crash/przerwanie MIĘDZY tymi dwoma zapisami (albo ręczna edycja/cofnięcie jednego pliku bez drugiego -
  dokładnie tak powstał ten stan przy tej publikacji) zostawia je niespójne: lock ma NOWY klucz dla danego zasobu,
  ale pole w `module.json` wciąż wskazuje na STARY (zasób zmieniony, wcześniej opublikowany pod innym kluczem).
  Dzisiejszy `resolveOriginal()` nie wykrywa tej desynchronizacji jako takiej - niepasujące pole `module.json`
  traktuje jak NIEOPUBLIKOWANĄ nazwę pliku źródłowego (to normalna ścieżka dla nowego, jeszcze nieopublikowanego
  zasobu), więc `readSource` szuka pliku o nazwie literalnie równej starej, już zahaszowanej ścieżce (np.
  `assets/wyludzone-haslo/scenes/biuro-anny.0177a2e4.svg`) w katalogu `assets/` - taki plik nie istnieje (prawdziwe
  źródło to `scenes/biuro-anny.svg`), więc rzuca mylący błąd "Zasób ... nie istnieje w katalogu assets/ modułu.",
  łatwy do odczytania jako "brakuje pliku źródłowego SVG", podczas gdy prawdziwy problem to nieaktualne pole w
  `module.json`. Reprodukcja (test `scripts/content/src/assets.test.ts`, `it.fails('B-093: ...')`, dodany w tym PR
  jako dokumentacja błędu - dziś celowo nie przechodzi, `it.fails` utrzymuje CI zielone): dwie kolejne, normalne
  publikacje tego samego zasobu pod dwiema różnymi treściami dają spójne pary (module.json, lock) na hashA i potem
  hashB; ręczne cofnięcie WYŁĄCZNIE pola `module.json` do klucza hashA (lock zostaje na hashB) symuluje crash
  między zapisami; trzeci przebieg `--assets` (bez żadnej nowej zmiany pliku źródłowego) dziś rzuca błąd zamiast się
  z tego naprawić.
- Akceptacja: kolejny `--assets` po takiej desynchronizacji NIE rzuca mylącego błędu o brakującym zasobie źródłowym.
  Minimalny wariant: `resolveOriginal()`/`runAssetsPipeline` rozpoznaje ten przypadek (pole `module.json` nie zgadza
  się z `entry.key`, ale `ref.id` JEST w locku) i albo się samo naprawia (nadpisuje pole w `module.json` kluczem z
  locka, skoro lock jest źródłem prawdy - D-068), albo rzuca jasny, odróżnialny komunikat wskazujący na desynchronizację
  między `module.json` i `assets.lock.json`, nie na brakujący plik źródłowy. Rozważyć też: jeden atomowy zapis obu
  plików (np. tymczasowe pliki + rename obu przed potwierdzeniem sukcesu) zamiast dwóch niezależnych
  `writeIfChanged`, żeby crash między nimi był strukturalnie niemożliwy, nie tylko wykrywalny post factum. Test z
  tego PR-u (`it.fails`) zamieniony na zwykłą asercję (bez `.fails`) i przechodzi.
- **Pokrewne (2026-09-24, zgłoszenie produkcyjne "audio nie gra, 0:00/0:00" - `feat/scene-overlay-fix`):** sprawdzone
  w kodzie - `media-src` w CSP już zawiera `CONTENT_BASE_URL` (`security-headers.ts:62`, test
  `security-headers.test.ts:59`) i `runAssetsPipeline` już mapuje `mp3` → `audio/mpeg` na `PUT` (`assets.ts:44,239`,
  test `r2.test.ts:53-67`) - żadne z tych dwóch podejrzeń nie jest dziś błędem w kodzie. Realne ryzyko tej samej klasy
  co powyżej: `store.head(key)` (`assets.ts:236`) pomija `PUT` (a więc i `ContentType`) dla KAŻDEGO klucza, który już
  istnieje w magazynie - jeśli obiekt trafił do R2 pod danym kluczem przed poprawką/wdrożeniem `Content-Type` (albo
  wgrany poza tym skryptem), kolejne `--assets` nigdy nie naprawi jego metadanych, bo `HEAD` się powiedzie. Nie
  potwierdzone bez dostępu do produkcji - do sprawdzenia: rzeczywisty nagłówek `Content-Type` zwracany dziś przez
  `content.unfooly.com` dla `assets/wyludzone-haslo/audio/poczta-glosowa.513da5fc.mp3` (DevTools/`curl -I`) i czy
  `CONTENT_BASE_URL` był ustawiony w env `apps/web` w momencie obserwacji. Jeśli metadane są faktycznie złe: naprawa
  to ręczny re-upload tego jednego obiektu (albo rozszerzenie naprawy z akceptacji wyżej o wymuszony `PUT` metadanych
  przy niezgodności, nie tylko o pole `module.json`).

### B-094 Przypisania NOT_STARTED/IN_PROGRESS przy bloku 0 mają się automatycznie przepinać na najnowszą wersję kursu przy imporcie
- Etykiety: `P2`, `feature`, `mod:kursy` · Źródło: zgłoszone przez właściciela produktu
- Opis: dziś `content-import` (`apps/api/src/scripts/content-import.ts`) po utworzeniu nowego `CourseVersion` (linie
  ~102-105, `tx.courseVersion.createMany`) NIE dotyka istniejących `CourseAssignment` - przypisanie pina się do
  wersji dopiero przy pierwszym `/start` (`CourseAssignment.courseVersionId`, nullable - "Wersja treści, na której
  pracownik zaczął kurs (null = jeszcze nie przypięta: pierwszy /start przypina)", `schema.prisma:980`), więc
  przypisania `NOT_STARTED` z `courseVersionId: null` i tak dostają NAJNOWSZĄ wersję automatycznie przy pierwszym
  starcie - to już działa. Realny brakujący przypadek to `IN_PROGRESS` z `currentBlockIndex = 0` (użytkownik
  zawołał `/start`, `courseVersionId` jest już przypięte, ale nie zdążył ukończyć nawet pierwszego bloku, czyli
  praktycznie nic z treści starej wersji nie widział) - dla takich przypisań `content-import` powinien nadpisać
  `courseVersionId` na nowo utworzoną wersję. Przypisania dalej niż blok 0 (choćby jeden ukończony blok) i
  `COMPLETED` zostają na swojej wersji bez zmian - to jest już bieżące, zamierzone zachowanie
  (`CLAUDE.md`/"Silnik szkoleń": "Treść jest wersjonowana i niemutowalna... zmiana treści = nowa wersja, przypisanie
  zostaje na swojej [wersji]") i to zachowanie NIE ma się zmieniać dla tych przypadków.
- **Uwaga projektowa:** `CourseAssignment` ma RLS po `organizationId` (Zasada nr 1) - `courses`/`course_versions` są
  globalne bez RLS (komentarz w `content-import.ts:13`), ale sam `UPDATE` przypisań musi iść przez bezpieczny wzorzec
  wielotenantowy (np. pętla `runInOrgContext` po organizacjach, które mają aktywne przypisania tego kursu, albo nowy,
  jawnie opisany i uzasadniony wyjątek w `TenantPrismaService`, zgodnie z listą wyjątków w `CLAUDE.md`) - `content-
  import` dziś pisze wyłącznie do tabel globalnych, więc to będzie pierwszy zapis do danych klienckich w tym skrypcie
  i wymaga jawnej decyzji, nie automatycznego dopisania.
- Akceptacja: po imporcie nowej wersji kursu `UPDATE` obejmuje WYŁĄCZNIE przypisania `status IN (NOT_STARTED,
  IN_PROGRESS)` AND `currentBlockIndex = 0` (dla `IN_PROGRESS`; `NOT_STARTED` i tak ma `courseVersionId: null` -
  weryfikacja, czy w ogóle trzeba je dotykać, czy tylko potwierdzić że zostają `null`) tego konkretnego `courseId`;
  przypisania z `currentBlockIndex > 0` i `status = COMPLETED` niezmienione; test w `apps/api` (happy path + granica
  `currentBlockIndex = 0` vs `1` + test izolacji A/B, jeśli `UPDATE` dotyka więcej niż jednej organizacji na raz).

### B-095 `CoursePlayer.exploratory.test.tsx` - test "mail: odpowiedź { selected }..." niestabilny w CI (2 razy: PR #35 i 2026-10-13 „Notatnik (1)”; zielony po ponownym uruchomieniu)
- Etykiety: `P2`, `tech-debt`, `mod:kursy` · Źródło: CI PR #35 (`docs/backlog-course-version-repin` - PR WYŁĄCZNIE
  dokumentacyjny, `docs/backlog-issues.md`, zero zmian w kodzie - test nie ma nic wspólnego z treścią PR-a)
- Opis: `lint + testy` (job `apps/web`) padł na teście `CoursePlayer.exploratory.test.tsx > ... > mail: odpowiedź
  { selected }, wynik w bloku, notatki z serwera od razu w notatniku, a po "Wstecz" wybór gracza i rozstrzygnięcie`
  (1 z 1282 testów). Lokalnie (ten sam commit, w izolacji i w całym pliku) przechodzi za każdym razem; ponowne
  uruchomienie TEGO SAMEGO joba CI (`gh run rerun --failed`) też przeszło bez zmian w kodzie - jednorazowy flake,
  nie deterministyczna regresja. Podejrzany fragment (niepotwierdzony, tylko obserwacja z lektury testu): test robi
  dwa `fireEvent.click` pod rząd bez `await`/`waitFor` między nimi (klik "Dalej" -> od razu klik "Wstecz" -> odczyt
  `review-block`, linie ~448-451) - jeśli przejście bloku ma cokolwiek asynchronicznego w drodze (efekt, mikrotaska),
  różnica w harmonogramowaniu między lokalną maszyną a runnerem CI (mniej rdzeni - CLAUDE.md reguła 8) mogłaby to
  ujawnić sporadycznie. Nie zweryfikowane debugerem/wielokrotnym powtórzeniem w CI - może się już nie powtórzyć.
- Akceptacja: jeśli to się powtórzy - dodać `await waitFor(...)` (albo `act()`) między klikiem "Dalej" a "Wstecz" w
  tym teście i sprawdzić, czy problem znika; jeśli NIE powtórzy się w rozsądnym oknie (np. kilka kolejnych PR-ów), ten
  wpis można zamknąć jako jednorazowy szum infrastruktury CI.
- **Powtórzyło się (2026-10-13, zgłoszenie właściciela przy przeglądzie modułu 3 - „Notatnik (1)”):** gałąź
  `feat/3b-modul-3-lancuszek-r2`, przebieg https://github.com/Unfooly/CyberSecElearnig/actions/runs/38375155710 (próba 1, job
  `lint + testy` https://github.com/Unfooly/CyberSecElearnig/actions/runs/38375155710/job/115221567194; próba 2 zielona bez zmian w kodzie).
  Ten sam test, inny krok: `Unable to find an accessible element with the role "button" and name /Notatnik \(1\)/` - przycisk miał jeszcze
  „Notatnik (0)”, czyli asercja przyszła przed wpisaniem notatek z odpowiedzi serwera (`getByRole` zamiast `findByRole`/`waitFor` po zapisie).
  Priorytet podniesiony do `P2` (drugie wystąpienie, blokuje CI do ponownego uruchomienia); akceptacja bez zmian, plus asercja licznika
  Notatnika przez `findByRole`.
- **Trzecie wystąpienie (2026-10-19, PR #134, https://github.com/Unfooly/CyberSecElearnig/actions/runs/39240542760) - poprawione w D-145:**
  asercja „Notatnik (1)” po odpowiedzi serwera przez `findByRole` (czeka na render z notatką). Do zamknięcia, jeśli nie powtórzy się w
  kolejnych PR-ach.
- **Czwarte wystąpienie (2026-11-21, `main` po PR #188, https://github.com/Unfooly/CyberSecElearnig/actions/runs/44934963624; PR był
  zielony, ponowne uruchomienie joba też):** ten sam test, kolejny krok - `Unable to find an element by: [data-testid="hint-bar"]`: dymek
  ostrzeżenia ustawia efekt widoku wyniku, a asercja szła przez `getByTestId` zaraz po `findByText` wyniku. Poprawione: `findByTestId`.
  Skutek czerwonego `main`: obrazy się nie budują, więc wdrożenie nie dostaje zmian - do czasu ponownego uruchomienia.
- Etykiety: `P3`, `tech-debt`, `mod:kursy` · Źródło: D-051
- Opis: usunięcie kursu z przypisaniami jest już zablokowane (RESTRICT), ale nie ma sposobu na wycofanie kursu z katalogu bez usuwania.
- Akceptacja: pole/status archiwizacji, ukrycie zarchiwizowanych przy nowych przypisaniach, istniejące przypisania dokańczalne.

### B-228 Liga działów na dashboardzie liczy `totals`, których nikt już nie pokazuje (D-313)
- Etykiety: `P3`, `tech-debt`, `mod:dashboard` · Źródło: D-313 (przegląd PR 2)
- Opis: D-313 usunął z karty „Liga działów” kafelki Osiągnięcia / Easter eggi / Serie, a web nie czyta już pola `league.totals`. API (`apps/api/src/dashboard/standing.service.ts`, `dashboard-standing.ts`) nadal przy każdym wejściu na dashboard pobiera odznaki organizacji z kwartału tylko po to, żeby je policzyć.
- Akceptacja: bez zapytania o odznaki i bez `totals` w odpowiedzi (DTO, `LeagueBadge`, testy spec i e2e); `buildLeague` bez parametru `badges`.
- **Zrobione** (2026-12-11): zapytanie o odznaki, `totals`, `LeagueBadge`/`LeagueTotals` i `SCORE_BASED_ACHIEVEMENTS` (używane tylko przez
  kafelki) usunięte; testy spec i e2e sprawdzają brak `totals`. Punkty ligi dalej bez osiągnięć (D-240).

### B-229 Zapis statusu zgłoszenia nadpisuje zmianę innego admina (brak `expectedStatus`) (D-314)
- Etykiety: `P3`, `bug`, `mod:zgloszenia` · Źródło: D-314 PR 5 (przegląd code-reviewer)
- Opis: `POST /threat-reports/inbox/:id/status` przyjmuje tylko nowy status. 409 wychodzi przy wyścigu w jednej transakcji albo przy
  braku zmiany, ale gdy inny admin zmieni status, a ten ma otwarte szczegóły, zapis po cichu go nadpisze (dziennik zapisze oba zdarzenia).
  Zachowanie sprzed D-314; nowy przepływ „wybierz, potem zapisz” wydłuża okno.
- Akceptacja: DTO przyjmuje `expectedStatus` (status widziany przez admina), API zwraca 409 przy niezgodności (warunek w `updateMany`),
  web wysyła go z widoku szczegółów i menu „•••” listy; test e2e dwóch adminów, test izolacji A/B bez zmian.

### B-230 Porządki po dashboardzie 1:1 (D-314 PR 7)
- Etykiety: `P3`, `tech-debt`, `mod:dashboard` · Źródło: D-314 PR 7 (przegląd code-reviewer)
- Opis: drobne uwagi odłożone z przeglądu: (1) `KpiGrid` ma własny `Intl.NumberFormat` dla „pp” obok `PERCENT` z `lib/dashboard-format.ts` -
  jeden formatter; (2) nazwa miesiąca wielką literą w `SimulationCalendarCard` (`charAt(0).toLocaleUpperCase`) - helper w `lib/datetime.ts`;
  (3) martwe `CHART.seriesBad`/`seriesGood` i `clickTone`/`SCORE_BANDS` (już tylko w testach) po zmianie wykresu phishingu na bursztyn/fiolet;
  (4) para `--c-warning`/`--c-accent` wykresu poza `theme-contrast.test.ts`; (5) pigułka `chip-below` przy kliknięciach bliskich 0% może
  wejść na podpisy osi X; (6) `RiskGroupPeople` - kliknięty przycisk dostaje `disabled` i fokus spada na `<body>` (stan sprzed PR 7);
  (7) zdanie „Otwarcie zapisuje się w dzienniku…” w ramce „Status pracowników” powtarza dymek „i” (minimum tekstu, D-313).
- Akceptacja: punkty 1-6 poprawione z testami (kontrast pary, fokus po wczytaniu listy grup), punkt 7 rozstrzygnięty przez właściciela.

### B-231 Paginacja rankingu osób (`/courses/ranking`) - API zwraca tylko pierwszą dwudziestkę (D-319, D-346)
- Stan po D-346: API zwraca dwudziestkę i `total` („#1 z 42”), makieta mówi „Top 20”, a wyszukiwarki nie ma - zgłoszenie aktualne tylko, jeśli
  właściciel zechce całą listę. Przy okazji: indeks `(organizationId, status, completedAt)` na `course_assignments` pod XP okresu (dziś
  wystarcza indeks po organizacji). Opis niżej jest sprzed D-346.
- Etykiety: `P3`, `feature`, `mod:grywalizacja` · Źródło: D-319 (zlecenie właściciela: stopka tabeli „Wyświetlono 1–10 z X pracowników”,
  przyciski „Poprzednia / Następna”)
- Opis: `GET /gamification/leaderboard` zwraca wyłącznie `top` (pierwsza dziesiątka) i `me` (własny wpis), bez łącznej liczby osób i bez
  kolejnych stron. D-319 dlatego nie dodał paginacji ani licznika „z X”; wyszukiwarka filtruje tylko załadowane wiersze tabeli.
- Akceptacja: endpoint z kursorem albo `page`/`pageSize` i `total` (ta sama zasada remisów i progu 5 aktywnych osób z D-309, te same pola
  wpisu - imię z inicjałem, dział od 5 osób, poziom, przypięte odznaki, XP), test izolacji A/B; web: stopka „Wyświetlono N–M z X”, neutralne
  przyciski „Poprzednia / Następna”, wyszukiwarka po stronie API (albo jawnie tylko na bieżącej stronie). Decyzja właściciela przed
  startem: czy pracownik ma widzieć całą listę organizacji (dziś świadomie tylko dziesiątka, D-309 - prywatność).

### B-232 Dymek przypiętej odznaki na prawej karcie podium może wyjść za prawą krawędź ekranu (D-319)
- Etykiety: `P3`, `bug`, `mod:grywalizacja` · Źródło: D-319 (przegląd code-reviewer)
- Opis: `PinnedBadges` (`apps/web/src/app/courses/_components/PinnedBadges.tsx`) pokazuje dymek pierwszej odznaki od jej lewej krawędzi
  (poprawka layout-check k2 na 844 px), pozostałe wyśrodkowane. Gdy na trzeciej karcie podium odznaki stoją przy prawej krawędzi ekranu,
  długi tytuł odznaki wychodzi w dymku poza ekran. layout-check tego nie łapie (sprawdza tylko pierwszą odznakę pierwszej karty).
- Akceptacja: dymek mieści się w ekranie niezależnie od położenia odznaki (pomiar i przesunięcie albo wyrównanie do krawędzi karty);
  layout-check (sekcja `ranking`) sprawdza dymek ostatniej odznaki ostatniej karty z długim tytułem na 390, 844 i 1024 px.

### B-233 Logowanie kontem Microsoft z okienka dodatku Outlook wraca na stronę startową (D-325)
- Etykiety: `P3`, `feature`, `mod:auth` · Źródło: D-325 (przegląd security-reviewer PR 3)
- Opis: ekran logowania otwarty z okienka łączenia dodatku (`/login?po=outlook`) po haśle wraca do `/outlook/connect.html`, a po
  „Zaloguj kontem Microsoft” - na stronę startową roli (powrót od Microsoftu nie zna `po=outlook`). Pracownik musi wtedy połączyć dodatek
  jeszcze raz; przy „Wymagaj logowania kontem Microsoft” to jedyna droga.
- Akceptacja: cel powrotu jako stała wartość z allowlisty zapisana w ciasteczku przepływu (nie w adresie); test callbacku; okienko
  łączenia działa w Outlooku (przeglądarka i klient desktop - ramka dodatku może blokować przekierowanie na Microsoft).

### B-234 Drobne poprawki panelu logowania kontem Microsoft (D-325)
- Etykiety: `P3`, `chore`, `mod:auth` · Źródło: D-325 (przegląd code-reviewer i security-reviewer PR #363, uwagi odłożone)
- Opis i akceptacja (każdy punkt osobno):
  1. `?sso=<kod>` zostaje w adresie po powrocie od Microsoftu, więc odświeżenie strony logowania albo ustawień pokazuje komunikat
     ponownie. Akceptacja: po pokazaniu komunikatu parametr znika z adresu (`router.replace` bez przeładowania), test.
  2. Po „Odłącz” (`MicrosoftSsoSettings.tsx`) przycisk znika i fokus spada na `body`. Akceptacja: fokus na przycisku „Podłącz Microsoft 365”
     albo na komunikacie, test.
  3. Brak automatycznej bramki na wywołanie funkcji z modułu `'use client'` w komponencie serwerowym (wywraca stronę w działaniu, a
     `next build`, tsc i vitest tego nie łapią - poznane na PR #363). Akceptacja: test albo reguła lint, która wykrywa w `page.tsx`/`layout.tsx`
     import nie-komponentu z pliku `'use client'`.
  4. Na ekranie logowania „Zaloguj” (hasło) i „Zaloguj kontem Microsoft” nie blokują się nawzajem w trakcie żądania. Akceptacja: w trakcie
     jednego oba są wyłączone, test.
  5. `POST /api/organization/sso/connect/start` nie przekazuje `Accept-Language` do API (logowanie przekazuje). Dziś bez skutku (API nie
     używa języka w tym przepływie). Akceptacja: ten sam zestaw nagłówków co trasa logowania.

### B-235 Okna dialogowe panelu: stos okien i drobne poprawki po oknie „Historia zmian” (D-328)
- Etykiety: `P3`, `chore`, `ui` · Źródło: D-328 (przegląd code-reviewer, uwagi odłożone)
- Opis i akceptacja (każdy punkt osobno):
  1. `Modal` nie zna stosu okien: dwa otwarte naraz (np. okno historii zmian + „Masz niezapisane zmiany” po „Wstecz” z niezapisanym
     szkicem) oba reagują na Escape, a pułapka Tab niższego okna przejmuje fokus spod tła górnego. Akceptacja: klawisze obsługuje tylko
     okno na wierzchu (stos w `Modal`), test dwóch okien.
  2. Po dociągnięciu ostatniej strony historii przycisk „Pokaż starsze zmiany” znika razem z fokusem (fokus na `body`). Akceptacja: fokus
     na pierwszy nowo dociągnięty wiersz albo na panel okna, test.
  3. Okno historii zeruje padding panelu przez `panelClassName="... !p-0"`. Akceptacja: prop `Modal` (np. `padded={false}`) zamiast `!important`,
     gdy pojawi się drugie takie okno.

### B-237 Domyślny limit 20 żądań na minutę na adres IP dzieli całe biuro klienta (D-347)
- Etykiety: `P2`, `bug`, `ops` · Źródło: D-347 (zgłoszenie właściciela „Nie udało się załadować rankingu”)
- Opis: D-347 podniosło limit tylko trzem odczytom rankingu. Pozostałe odczyty stron pracownika (m.in. `GET /courses/my`, `/courses/catalog`,
  `/users/me/gamification`, `/users/me/display-name`, `/certificates/my-paths`, `/gamification/badges`) zostają na 20/min na adres IP, więc
  szkolenie grupowe w jednym biurze może dostać np. „Nie udało się załadować listy kursów”. Bez `TRUST_PROXY=true` licznik jest wspólny dla
  wszystkich klientów (API ostrzega o tym w logu startu). Strony nie zapisują statusu błędu z API, więc 429 nie da się odróżnić od 500
  bez logów API. Powiązane: B-142 (3), B-231 (indeks pod XP okresu).
- Akceptacja: odczyty z sesją liczone na użytkownika, z osobnym, wyższym limitem na adres IP; trasy publiczne i logowanie bez zmian; test
  dwóch użytkowników za jednym adresem; status nieudanego odczytu w logu web (bez danych osobowych).

### B-238 Działy: nazwa niepowtarzalna bez względu na wielkość liter w bazie i dziennik zmian (D-351)
- Etykiety: `P3`, `enhancement` · Źródło: przeglądy D-351
- Opis: (1) unikalny indeks działów rozróżnia wielkość liter, więc dwa równoległe zapisy „IT” i „it” albo import CSV z inną wielkością liter
  tworzą dwa działy. (2) Dodanie, zmiana nazwy i usunięcie działu oraz zbiorcza zmiana działu osób nie trafiają do dziennika zmian ustawień,
  a zmieniają grupy w zestawieniach i zakres kierownika działu (tak samo jak dotychczasowa pojedyncza zmiana przez `PATCH /users/:id`).
- Akceptacja: unikalny indeks na `lower(name)` (migracja z obsługą istniejących duplikatów), import dopasowuje dział bez względu na wielkość
  liter; wpisy w dzienniku z samymi identyfikatorami i liczbą osób.

### B-239 Przypomnienia administratora: ślad zlecenia i informacja o nieudanej wysyłce (D-352)
- Etykiety: `P3`, `enhancement` · Źródło: przeglądy D-352
- Opis: (1) nie zapisujemy, kto i kiedy zlecił przypomnienie o zaległych szkoleniach - zostaje tylko znacznik dnia przy osobie (dziennik
  zmian ustawień ma CHECK na rodzaj wpisu, więc wymaga migracji). (2) Gdy poczta nie działa przez wszystkie 3 próby zadania, reszta osób
  nie dostaje maila, a administrator widział wcześniej „Wysyłamy przypomnienie do N osób”.
- Akceptacja: wpis z id administratora, liczbą odbiorców i listą kursów (bez danych pracowników); administrator widzi, że wysyłka się nie
  powiodła, i może ją ponowić.

### B-242 Ustawienia: własne logo organizacji i zmiana nazwy wyświetlanej (D-356)
- Etykiety: `P3`, `enhancement` · Źródło: makieta właściciela z 2026-12-16
- Opis: makieta Ustawień ma przycisk „Prześlij logo” („Widoczne w raportach PDF”) i pole nazwy wyglądające na edytowalne. Dziś (1) logo
  nie istnieje w API ani w raportach - przycisk jest nieaktywny z etykietą „Wkrótce”, a na jego miejscu są inicjały z nazwy; (2) API
  przyjmuje `name` w `PATCH /organization/settings`, ale BFF celowo go nie przepuszcza, a zmiana nazwy nie ma rodzaju wpisu w „Historii
  zmian” (CHECK w bazie). Obie rzeczy wymagają migracji (logo: przechowywanie pliku z kontrolą typu i rozmiaru, tylko obraz rastrowy;
  nazwa: nowy rodzaj wpisu), więc PR scala człowiek.
- Akceptacja: administrator wgrywa i usuwa logo (PNG/JPEG do ustalonego rozmiaru, bez SVG), logo widać w raportach PDF; zmiana nazwy
  wyświetlanej z wpisem w „Historii zmian”; testy izolacji A/B.

### B-241 Zgłoszenia: ślad eksportu listy w dzienniku (D-355)
- Etykiety: `P2`, `security` · Źródło: przegląd bezpieczeństwa D-355
- Opis: `GET /threat-reports/inbox/export` oddaje do 5000 tematów i nadawców naraz i nie zostawia śladu (eksport wyników kampanii jest
  zapisywany). Przejęta sesja administratora albo odchodzący administrator wynosi listę bez wiedzy organizacji. Wpis wymaga nowej tabeli
  albo rodzaju zdarzenia (migracja); nie może to być wpis wglądu, bo ten oznacza dostęp do tożsamości zgłaszającego.
- Akceptacja: wpis „eksport” (kto, kiedy, filtry, liczba wierszy) widoczny dla administratorów organizacji; test izolacji A/B.

### B-240 Szablony: kategoria i trudność własnych szablonów oraz szkice kampanii (D-353, D-354)
- Etykiety: `P3`, `enhancement` · Źródło: makiety właściciela z 2026-12-16
- Opis: (1) kategorię i trudność mają tylko szablony globalne i ich kopie (stałe w API); szablon napisany od zera albo ze zrzutu maila
  pokazuje „Bez kategorii” i kreskę. (2) Makieta Kampanii ma zakładkę „Szkice” i akcję „Edytuj →” - dziś kreator trzyma stan tylko
  w przeglądarce. Obie rzeczy wymagają migracji (kolumny w `phishing_templates`, tabela szkiców kampanii z RLS), więc PR scala człowiek.
- Akceptacja: administrator ustawia kategorię i trudność własnego szablonu w edytorze; szkic kampanii zapisuje się na serwerze, jest
  widoczny na liście kampanii i da się go dokończyć albo usunąć; testy izolacji A/B.
