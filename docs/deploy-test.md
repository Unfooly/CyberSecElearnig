# Wdrożenie testowe na VPS przez Cloudflare Tunnel i obrazy z GHCR

Cel: postawić Unfooly na VPS-ie **bez otwierania portów 80/443** i **bez budowania czegokolwiek na
VPS**. Ruch z internetu wchodzi przez Cloudflare Tunnel (`cloudflared` łączy się z Cloudflare
wychodząco, TLS terminuje Cloudflare), a do aplikacji dociera tylko usługa `web`. `api`, Postgres i
Redis nie są wystawione na zewnątrz. Obrazy `api` i `web` buduje GitHub Actions i wypycha do GHCR;
VPS je tylko pobiera.

```
push do main --> GitHub Actions: lint + testy --> build --> ghcr.io/unfooly/cybersecelearnig-{api,web}
                                                                     |
                                                            docker compose pull (VPS)
                                                                     v
przeglądarka --https--> Cloudflare --tunel--> cloudflared --> web:3000 --> api:3001 --> postgres / redis
```

Pełniejszy opis obrazów i sekretów: `README.md`, sekcja „Wdrożenie produkcyjne”.

## VPS nie buduje obrazów i tak ma zostać

VPS ma 1 GB RAM. `next build` (i kompilacja `bcrypt` w obrazie api) kończy się tam `SIGKILL`/OOM
nawet z 2 GB swapu. To nie jest błąd konfiguracji, tylko brak zasobów - dlatego **na VPS nie
uruchamiamy `docker compose build` ani `docker build`**. `docker-compose.prod.yml` celowo nie ma
sekcji `build:` dla `api`, `web` i `migrate` (używają gotowych obrazów z GHCR). Sekcje `build:`
istnieją wyłącznie w `docker-compose.prodlocal.yml` (lokalny test na maszynie dewelopera).

## Nazwy obrazów

| Usługa | Obraz w GHCR |
|---|---|
| `api` i `migrate` | `ghcr.io/unfooly/cybersecelearnig-api` |
| `web` | `ghcr.io/unfooly/cybersecelearnig-web` |

Tagi: `:latest` (ostatni udany build z `main`) oraz `:sha-<7 znaków commita>` (np. `sha-1a2b3c4`).
Tag wybiera zmienna `IMAGE_TAG` w `.env.prod` (domyślnie `latest`), prefiks `IMAGE_PREFIX` (domyślnie
`ghcr.io/unfooly/cybersecelearnig`). Nazwy w GHCR są zawsze pisane małymi literami.

**Skąd bierze się nazwa:** workflow składa ją z `github.repository_owner` (konto lub organizacja, tu
`Unfooly` -> `unfooly`) i nazwy repozytorium: `ghcr.io/<owner>/<repo>-<api|web>`, nic nie jest wpisane
na sztywno w workflow. Compose nie zna kontekstu GitHuba, więc jego domyślny prefiks jest wpisany w
`docker-compose.prod.yml`, a na VPS ustawiasz go jawnie w `.env.prod` (`IMAGE_PREFIX`). **Po
przeniesieniu repozytorium do innego właściciela lub zmianie jego nazwy** zmień `IMAGE_PREFIX` w
`.env.prod` (i domyślną wartość w compose), a stare paczki w GHCR zostają pod starym właścicielem.

**Repozytorium w organizacji:** paczki tworzone przez workflow są przypisane do repozytorium, a ich
widoczność dziedziczy ustawienia organizacji (Organization → Settings → Packages). Sprawdź w
Package settings → „Manage Actions access”, że repozytorium ma rolę **Write** (inaczej workflow nie
wypchnie obrazu ani nie posprząta starych wersji).

Workflow `.github/workflows/build-images.yml` uruchamia się na **pull requeście do `main`** (zawsze, także z samymi
dokumentami), na push do `main` (poza zmianami w `docs/` i `*.md`) oraz ręcznie (`workflow_dispatch`). Zawsze najpierw
joby `test` („lint + testy”: lint api i web, testy jednostkowe api i web, `typecheck` web, testy skryptów i hooków) i `e2e`
(„testy e2e (api)” na Postgresie i Redisie w kontenerach serwisowych, szeregowo). **Obrazy budują się i publikują tylko z
gałęzi `main`** (push albo ręczne uruchomienie na `main`), dopiero gdy oba sprawdzenia przejdą: joby `images` i `cleanup`
są pomijane na pull requeście i przy ręcznym uruchomieniu z innej gałęzi (PR niczego nie buduje ani nie publikuje).
Padnięte testy = brak nowych obrazów. Skrypt przeglądarkowy Playwright (`docs/e2e-registration.md`) nie jest częścią workflow.

## Wymagania

- VPS (Ubuntu 24.04, min. 1 GB RAM) z Dockerem i pluginem `docker compose`. Buildx nie jest potrzebny.
- Domena w Cloudflare (strefa DNS zarządzana przez Cloudflare).
- Konto MailerSend ze zweryfikowaną domeną nadawcy i tokenem API (bez tego `api` na produkcji
  nie wystartuje).
- Konto GitHub z dostępem do repozytorium (do utworzenia tokenu read-only, patrz niżej).

## 1. Tunel w panelu Cloudflare (jednorazowo)

1. Cloudflare Zero Trust → **Networks → Tunnels → Create a tunnel** → typ **Cloudflared**.
2. Nazwij tunel (np. `unfooly-test`) i skopiuj **token** z komendy „Install and run”
   (wartość po `--token`). Nie uruchamiaj tej komendy na VPS - zrobi to compose.
3. Zakładka **Public Hostname → Add**:
   - Subdomain/Domain: np. `app.twoja-domena.pl`
   - Service: **HTTP**, URL: `web:3000` (nazwa usługi compose, nie `localhost`)
4. Tylko `web` ma być publiczny. **Nie** dodawaj hostname dla `api` - przeglądarka rozmawia
   wyłącznie z `web` (BFF), a `web` woła `api` wewnątrz sieci compose.

## 2. Dostęp VPS do obrazów w GHCR (jednorazowo)

Obrazy w GHCR dla **prywatnego** repozytorium są **prywatne**, więc VPS musi się zalogować. Robi to
tokenem **tylko do odczytu**.

1. GitHub → **Settings → Developer settings → Personal access tokens → Tokens (classic) →
   Generate new token (classic)**. (GHCR nie obsługuje tokenów „fine-grained”, wymagany jest classic.)
2. Nazwa np. `vps-unfooly-ghcr-read`, ważność np. 90 dni (ustaw przypomnienie o rotacji).
3. Zaznacz **wyłącznie** `read:packages`. Nic więcej: bez `repo`, `write:packages`,
   `delete:packages`, `workflow`.
4. Skopiuj token (GitHub pokaże go raz).
5. Jeśli organizacja `Unfooly` wymaga SSO/SAML, obok tokenu kliknij **Configure SSO → Authorize** dla
   tej organizacji - bez tego `docker login`/`pull` zwróci `denied`. Konto tokenu musi być członkiem
   organizacji z dostępem do odczytu paczek (Package settings → Manage access).

**Nie wolno** używać na VPS tokenu z szerszymi uprawnieniami (np. PAT z `repo` albo
`write:packages`): wyciek tokenu z serwera oznaczałby wtedy dostęp do kodu lub możliwość
podmiany obrazów. Token z samym `read:packages` pozwala tylko pobierać obrazy. Uwaga: token
classic dotyczy wszystkich pakietów konta, które może czytać jego właściciel, więc jeśli to
możliwe, załóż go na dedykowanym koncie z dostępem tylko do tego repozytorium. Gdy token wycieknie
lub przestanie być potrzebny: GitHub → Settings → Tokens → **Delete**.

Logowanie na VPS (token przez stdin, żeby nie trafił do historii powłoki):

```bash
read -rs GHCR_TOKEN && echo "$GHCR_TOKEN" | docker login ghcr.io -u <twoj-login-github> --password-stdin && unset GHCR_TOKEN
chmod 600 ~/.docker/config.json     # Docker zapisuje tam poświadczenia
```

Sprawdzenie: `docker pull ghcr.io/unfooly/cybersecelearnig-web:latest` (wymaga, żeby workflow
przeszedł przynajmniej raz).

## 3. Pliki na VPS

```bash
git clone https://github.com/Unfooly/CyberSecElearnig.git unfooly && cd unfooly
cp .env.prod.example .env.prod
chmod 600 .env.prod
```

Uzupełnij `.env.prod` (każda pozycja jest opisana w pliku). Minimum:

- `TUNNEL_TOKEN` (z kroku 1), `COMPOSE_PROFILES=tunnel` (jest domyślnie w przykładzie).
- `IMAGE_TAG` (domyślnie `latest`; do wycofania patrz niżej).
- Hasła Postgresa: `POSTGRES_PASSWORD` oraz `APP_DB_PASSWORD` - **to samo hasło dosłownie** w
  `DATABASE_URL` / `DATABASE_URL_APP` (compose nie podstawia zmiennych wewnątrz env_file).
  W `DATABASE_URL_APP` zostaw `&connection_limit=10` z przykładu: bez niego rozmiar puli Prisma zależy od liczby rdzeni
  maszyny (2 x rdzenie + 1), a tworzenie kampanii czeka na blokadę doradczą, trzymając połączenie.
- `JWT_SECRET`, `JWT_REFRESH_SECRET` (`openssl rand -hex 32`, różne od siebie).
- `FRONTEND_URL` = publiczny adres z kroku 1, z `https://`.
- `MAILERSEND_API_TOKEN`, `EMAIL_FROM` (z zweryfikowanej domeny), `SALES_EMAIL`.

**`.env.prod` jest jedynym plikiem konfiguracji na VPS.** Kontenery `api`, `web` i `migrate` czytają
z niego swoje zmienne środowiskowe (`env_file: ${ENV_FILE:-.env.prod}` w compose), a ten sam plik
podajesz compose flagą `--env-file .env.prod` do interpolacji (`IMAGE_TAG`, `TUNNEL_TOKEN`, hasła
Postgresa, profile). Dlatego **każde** polecenie compose w tej instrukcji ma `--env-file .env.prod`.
Dev-owy `.env` (np. z `FRONTEND_URL=http://localhost:3000`) kontenery na VPS **nie** czytają; wcześniej
czytały go, przez co linki w mailach wskazywały localhost. Jeśli na VPS leży stary `.env`, usuń go
albo przenieś sekrety do `.env.prod`, żeby nie mylił.

Żeby nie pisać flag za każdym razem, w sesji powłoki (lub w `~/.bashrc`):

```bash
export COMPOSE_FILE=docker-compose.prod.yml COMPOSE_ENV_FILES=.env.prod
# wtedy wystarczy: docker compose pull && docker compose up -d
```

Gdy zapomnisz flagi, compose przerwie się błędem `required variable POSTGRES_PASSWORD is missing`
(zamierzone zabezpieczenie), zamiast po cichu wystartować z nie tym plikiem.

## 4. Pierwszy start

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml pull
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d postgres redis
docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm migrate      # migracje widoczne w wyjściu
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d                 # api, web, cloudflared
docker compose --env-file .env.prod -f docker-compose.prod.yml ps
```

## 5. Kolejne wdrożenia

> **Uwaga - kolejność wdrożenia modelu samoobsługowej rejestracji firmy.** Wdrożenie na VPS ma iść
> bezpośrednio z obrazu zbudowanego **po etapie 5** (formularz rejestracji bez hasła + ekran
> weryfikacji domeny), **nigdy z obrazu etapu 2** (commit `49857e2`). Etap 2 tworzył admina ze
> statusem ACTIVE i hasłem z formularza (pre-hijacking); od etapu 3 rejestracja jest bezpieczna, ale
> dopiero po etapie 5 użytkownik ma w UI komplet ekranów. Produkcja jest dziś na obrazie sprzed
> etapu 1 i bez kont z pośrednich etapów.

Najpierw poczekaj, aż workflow **build-images** dla Twojego commita będzie zielony (zakładka
Actions w repozytorium). Potem na VPS:

```bash
cd ~/unfooly
git pull                                                        # compose, docs, .env.prod.example
docker compose --env-file .env.prod -f docker-compose.prod.yml pull                  # nowe obrazy z GHCR
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d                 # migrate biegnie sam przed api
```

`git pull` jest potrzebny tylko na pliki (compose, Caddyfile, dokumentację) - kod aplikacji jest w
obrazach. `up -d --no-deps api` **pomija** migracje; jeśli nowy kod ma migracje, użyj wersji wyżej
albo najpierw `run --rm migrate`.

**Wycofanie do poprzedniej wersji:** ustaw w `.env.prod` `IMAGE_TAG=sha-<krótki-hash-poprzedniego-commita>`,
potem `docker compose --env-file .env.prod -f docker-compose.prod.yml pull && docker compose --env-file .env.prod -f docker-compose.prod.yml up -d`.
(Migracje bazy nie są automatycznie cofane.)

## 6. Lista kontrolna po wdrożeniu

Wszystkie polecenia z VPS-a (lub z dowolnego miejsca, gdzie jest publiczny adres).

1. **Kontenery:** `docker compose --env-file .env.prod -f docker-compose.prod.yml ps` - `postgres`, `redis`, `api`,
   `web`, `cloudflared` w stanie `running`/`healthy`; `migrate` w stanie `exited (0)`.
2. **Właściwy obraz:** `docker compose --env-file .env.prod -f docker-compose.prod.yml images` - `api`/`web` z tagiem
   zgodnym z `IMAGE_TAG`.
3. **Tunel połączony:** `docker compose --env-file .env.prod -f docker-compose.prod.yml logs cloudflared | tail` -
   linie „Registered tunnel connection”. W panelu Cloudflare tunel ma status **Healthy**.
4. **Strona z internetu:** `curl -sI https://app.twoja-domena.pl/` - `HTTP/2 200`.
   `curl -sI https://app.twoja-domena.pl/login` - `200`.
5. **Porty zamknięte:** `nmap -Pn -p 80,443,3000,3001,5432,6379 <IP-VPS>` z zewnątrz - wszystkie
   `closed`/`filtered`. Publicznie działa wyłącznie przez Cloudflare.
6. **Migracje zaaplikowane:**
   `docker compose --env-file .env.prod -f docker-compose.prod.yml logs migrate | tail` -
   „All migrations have been successfully applied” (lub „No pending migrations to apply”).
6a. **Import treści:** `docker compose --env-file .env.prod -f docker-compose.prod.yml logs content-import` - jeden
    wiersz `[content-import] OK: ...` na moduł (albo `Brak modułów do zaimportowania`, jeśli obraz jeszcze nie ma
    żadnego `module.json`). Usługa jest jednorazowa i NIEZALEŻNA od `api` (D-051 pkt 11): jej ewentualna awaria
    (np. uszkodzony `module.json`) NIE blokuje ani nie opóźnia startu `api` - `exited (1)` tu jest widoczny wyłącznie
    w tym logu i w kodzie wyjścia kontenera, sprawdź to osobno po każdym `up -d`.
7. **Logowanie i cookies:** zaloguj się w przeglądarce. W narzędziach deweloperskich cookies
   `access_token` / `refresh_token` mają flagi `HttpOnly` i `Secure`. ORG_ADMIN ląduje na
   `/dashboard`, pozostałe role na `/courses`.
8. **E-mail:** zarejestruj organizację - powinien przyjść mail z linkiem weryfikacyjnym
   (adres w linku zaczyna się od `FRONTEND_URL`, logo w mailu się ładuje).
9. **Formularz demo:** wyślij formularz na stronie głównej - zgłoszenie dociera na `SALES_EMAIL`.
10. **Izolacja danych:** dwie organizacje, użytkownik A nie widzi danych B (testy e2e
    `rls.e2e-spec.ts` uruchamiaj na kopii bazy, nie na produkcji).

## 7. Diagnostyka

| Objaw | Najczęstsza przyczyna |
|---|---|
| `pull access denied` / `unauthorized` przy `pull` | Brak logowania do `ghcr.io` (krok 2), wygasły lub usunięty token, albo token bez `read:packages`. Powtórz `docker login`. |
| `manifest unknown` / `not found` przy `pull` | Workflow jeszcze nie zbudował obrazu (sprawdź zakładkę Actions), albo `IMAGE_TAG` wskazuje nieistniejący tag. |
| Ktoś próbuje `docker compose build` na VPS i dostaje OOM | Nie buduj na VPS - patrz sekcja „VPS nie buduje obrazów”. Poczekaj na workflow i zrób `pull`. |
| Workflow czerwony na kroku lint/testy | Obrazy się nie wypchnęły (zamierzone). Napraw błąd, wypchnij poprawkę; na VPS zostaje poprzednia wersja. |
| Cloudflare pokazuje błąd 502/1033 | `cloudflared` nie działa (pusty/zły `TUNNEL_TOKEN`) albo Public Hostname wskazuje `localhost` zamiast `web:3000`. |
| `cloudflared` restartuje się | Zły token. `docker compose ... logs cloudflared`. |
| `api` nie startuje, `migrate` w stanie `exited (1)` | Błąd migracji lub zły `DATABASE_URL`/hasło. `logs migrate`. Api nie wystartuje, dopóki `migrate` nie zakończy się kodem 0 (to zamierzone). |
| `content-import` w stanie `exited (1)`, `api` działa normalnie | Zamierzone (D-051 pkt 11): `api` NIE zależy od `content-import`. `logs content-import` pokaże błąd na module (zły `module.json` albo przejściowy błąd bazy) - popraw treść i uruchom ponownie: `docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm content-import`. |
| `api` kończy się od razu z błędem o e-mailu | Na produkcji wymagane `MAILERSEND_API_TOKEN` i `EMAIL_FROM`. |
| Logowanie „przechodzi”, ale wraca na `/login` | `FRONTEND_URL`/hostname bez `https` albo dostęp przez `http` (cookies `Secure`); użyj adresu z `https://`. |
| Linki w mailach wskazują localhost | `FRONTEND_URL` nie ustawione na publiczny adres. |
| `required variable ... is missing` albo `env file .env.prod not found` przy `compose` | Polecenie bez `--env-file .env.prod`, brak pliku `.env.prod` w katalogu projektu albo pusta zmienna w nim. |
| Linki w mailach z `localhost:3000` mimo poprawnego `FRONTEND_URL` w `.env.prod` | Kontener wystartował ze starą konfiguracją (sprzed przejścia na `.env.prod`). `up -d --force-recreate api web`; sprawdź: `docker compose --env-file .env.prod exec api printenv FRONTEND_URL`. |

## 8. Wycofanie i sprzątanie

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml down          # zatrzymuje kontenery, dane zostają
bash scripts/ops/disk-cleanup.sh                        # stare obrazy (> 7 dni), cache buildera, journald - docs/ops/DISK.md
```

Nigdy nie czyść wolumenów (`down -v`, `volume prune`, `system prune`, `--volumes`) - `postgres_data` to baza bez kopii zapasowej
(B-117). Jedyny wyjątek to jednorazowy reset przed publicznym startem (sekcja 9), świadomie i ręcznie.

Rotacja tokenu tunelu: w panelu Cloudflare wygeneruj nowy token, podmień `TUNNEL_TOKEN` w `.env.prod`
i `docker compose --env-file .env.prod -f docker-compose.prod.yml up -d cloudflared`. Rotacja tokenu GHCR: załóż nowy
(krok 2), `docker login ghcr.io` ponownie, stary usuń w ustawieniach GitHuba.

## 9. Checklista startu produkcyjnego (publiczne udostępnienie)

To jest lista **warunków twardych**: dopóki którykolwiek punkt z sekcji A nie jest spełniony, **nie wdrażamy
publicznie** (środowisko testowe z placeholderami i `draft-1` jest w porządku, ale nie może przyjmować
prawdziwych klientów).

### A. Warunki blokujące

- [ ] **Dokumenty prawne są finalne.** Wersja dokumentów zapisywana w `LegalAcceptance` (stała
  `LEGAL_DOCUMENT_VERSION` w `packages/shared`) wskazuje na **finalny** regulamin i politykę prywatności
  (nie `draft-1`), a strony `/regulamin`, `/polityka-prywatnosci` i `/bezpieczenstwo`:
  - nie zawierają żadnych `[DO UZUPEŁNIENIA]` (`grep -r "DO UZUPE" apps/web/src` zwraca pusto),
  - nie mają `noindex` (usuń `robots: { index: false, follow: false }` z ich `metadata`) i nie mają żółtego
    banera „wersja robocza” (`LegalPage`),
  - **Wszystkie organizacje testowe są skasowane przed startem** (na VPS: `docker compose --env-file .env.prod -f
    docker-compose.prod.yml down -v`, czyli świeża baza z migracji) - żadna zgoda na wersję roboczą `draft-1` nie
    przechodzi na produkcję. Sprawdź po starcie: `select count(*) from legal_acceptances where version = 'draft-1'`
    (na produkcji musi zwrócić 0).
- [ ] **Checklista polityki prywatności** (`docs/legal/privacy-policy-checklist.md`) przejrzona z prawnikiem/IOD,
  a wszystkie pozycje odzwierciedlone w polityce.
- [ ] **Wdrożenie z obrazu po etapie 5 lub nowszego** - nigdy z obrazu etapu 2 (patrz uwaga w sekcji 5).
- [ ] **Domena nadawcy e-mail** własna i zweryfikowana w MailerSend (SPF, DKIM, DMARC); kampanie phishingowe z
  OSOBNEJ domeny niż e-maile transakcyjne (`CLAUDE.md`). Trial-owa domena MailerSend nie wystarcza.
- [ ] **Symulacje phishingowe - nadawca i strona lądowania** (warunek blokujący włączenia kampanii; kroki: sekcja 10):
  - domena nadawcy (`PHISHING_EMAIL_DOMAIN`) ma zweryfikowane **SPF, DKIM i DMARC** u dostawcy transportu i nie
    pokrywa się z domeną `EMAIL_FROM` ani hostem `FRONTEND_URL` (API blokuje transport na produkcji przy
    pokrywaniu: `GET /phishing/config` pokazuje `reason`),
  - ustawione `PHISHING_MAIL_TRANSPORT` (mailersend/smtp; `log` jest na produkcji zabroniony) i **własny**
    `PHISHING_MAILERSEND_API_TOKEN` (albo `PHISHING_SMTP_URL`),
  - `PHISHING_LANDING_BASE_URL` wskazuje **osobną domenę** strony lądowania (`https://`), routowaną do web; bez tego
    reputacja domeny aplikacji zależy od linków z symulacji.
- [ ] **Limit na brzegu dla publicznego śledzenia** (`/t/*`, `/api/t/*`): reguła WAF/rate limiting w Cloudflare (limit
  w API to 120/min na adres w pamięci procesu, bez współdzielenia między instancjami), `TRUST_PROXY=true`, API dostępne
  wyłącznie z sieci wewnętrznej, web tylko przez tunel (inaczej nagłówek `CF-Connecting-IP` da się podszyć). Logi
  dostępowe zawierają tokeny z linków - ograniczyć dostęp i retencję.
- [ ] **Scenariusz ręczny** z `docs/e2e-registration.md` przeszedł na środowisku z prawdziwym MailerSend i DNS
  (rejestracja -> mail -> hasło -> rekord TXT -> odblokowanie -> sprzątanie).
- [ ] **Sekrety i tryby deweloperskie wyłączone:** brak `ALLOW_EMAIL_DEV_MODE`, ustawiony `MAILERSEND_API_TOKEN` i
  `EMAIL_FROM`, `FRONTEND_URL` na publiczny `https://`, wygenerowane nowe `JWT_SECRET`/`JWT_REFRESH_SECRET`, brak
  kont demo z seedów (`seed-dev-roles`) w bazie produkcyjnej.
- [ ] **`TRUST_PROXY=true` w `.env.prod`** (tunel Cloudflare): bez tego wszyscy użytkownicy dzielą jeden licznik limitów
  (adres kontenera web). Po wdrożeniu sprawdź: dwa różne IP nie blokują się nawzajem po przekroczeniu limitu
  (np. 4 zgłoszenia „Umów demo” z jednego IP => 429, z drugiego => 202). Api bez wystawionych portów.
- [ ] **Redis z trwałością** (AOF/RDB) i `BACKGROUND_JOBS_ENABLED` niewyłączone: bez workera nie działa sprzątanie
  organizacji PENDING (14 dni) ani przypomnienie po 7 dniach.
- [ ] **Kopie zapasowe bazy** (harmonogram + sprawdzone odtworzenie) i region UE (RODO).
- [ ] **Brak przypisań na wersjach kursów sprzed i18n-4** (D-137: odtwarzacz nie rysuje już warstwy tekstu `textLayer`, więc
  grafiki takich wersji są bez napisów). Tylko odczyt, rolą kopii (omija RLS, tylko `SELECT` - wyjątek nr 8 w CLAUDE.md), jedna linia:

  ```bash
  docker compose --env-file .env.prod -f docker-compose.prod.yml exec -T postgres psql -U cyberszkolo_backup -d cyberszkolo -c 'SELECT count(*) FROM course_assignments a JOIN course_versions v ON v.id = a."courseVersionId" WHERE v."contentBlocks"::text LIKE '"'"'%"textLayer"%'"'"';'
  ```

  Wynik ma być **0** (inaczej: nowy `content-import` i nowe przypisania albo usunięcie organizacji testowych, jak wyżej). Przypisania bez
  wersji (`courseVersionId` puste) przypinają się przy starcie do najnowszej wersji - zapytanie ich nie liczy.

### B. Zalecane przed startem (z backlogu rejestracji, README)

- [ ] CAPTCHA na `/auth/register` i limit globalny/na domenę dla niezweryfikowanych organizacji.
- [ ] Monitoring/alert na logi „zadanie w tle ... nie powiodło się” (rejestracja, sprzątanie organizacji).

## Seed konta administratora ze zweryfikowaną domeną (tylko środowisko TESTOWE)

Skrót do pracy na środowisku testowym: jedna organizacja (`ACTIVE`, domena już zweryfikowana) i jedno konto `ORG_ADMIN`, bez
rejestracji i rekordu DNS TXT. **To świadomy wyjątek od zasady z `CLAUDE.md`** (`verifiedAt` i `ACTIVE` ustawia normalnie tylko
`DomainVerificationService`), więc: nigdy na środowisku z prawdziwymi klientami; na `NODE_ENV=production` skrypt odmawia, dopóki nie
ustawisz `SEED_CONFIRM_TEST_ENVIRONMENT=yes-this-is-not-real-customer-data`. Pełna ścieżka rejestracji z DNS (`docs/e2e-registration.md`)
zostaje jedynym sposobem na produkcji.

- **Hasło jest losowe i nieznane** (nigdzie niewypisywane): wejście przez „Zapomniałem hasła” na stronie logowania (link z maila).
  Na koncie MailerSend w trybie próbnym mail dojdzie tylko na adres dozwolony dla konta (zwykle adres właściciela) - `jakub.pieterwas@aries-it.pl`
  musi nim być albo domena nadawcy musi być zweryfikowana.
- Skrypt niczego nie nadpisuje: istniejące konto o tym e-mailu albo domena już zweryfikowana w innej organizacji => błąd i cofnięta
  transakcja (usuń wcześniej starą organizację, np. `aries-it.pl` z wcześniejszych testów).
- Wymaga obrazu API zawierającego `apps/api/prisma/seed-org-admin.js` (po `pull` obrazu zbudowanego z tego commita):

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml pull
docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm --no-deps \
  -e SEED_ADMIN_EMAIL=jakub.pieterwas@aries-it.pl \
  -e SEED_ORGANIZATION_NAME="Aries IT" \
  -e SEED_CONFIRM_TEST_ENVIRONMENT=yes-this-is-not-real-customer-data \
  migrate node apps/api/prisma/seed-org-admin.js
```

  Usługa `migrate` ma połączenie właściciela schematu (`DATABASE_URL`). Lokalnie (dev): `cd apps/api && SEED_ADMIN_EMAIL=... npx dotenv -e ../../.env -- node prisma/seed-org-admin.js`.
  Przed wykonaniem na VPS sprawdź, że w bazie nie ma konta ani zweryfikowanej domeny `aries-it.pl`. Test skryptu: `apps/api/test/seed-org-admin.e2e-spec.ts`.

## Seed przykładowych pracowników (tylko środowisko TESTOWE / demo)

Wypełnia istniejącą organizację danymi przykładowymi (D-269): 40 fikcyjnych osób w 6 działach (menedżer w każdym), przypisane kursy
(ukończone, w trakcie, po terminie), 2 ścieżki szkoleń z zapisami, 2 zakończone kampanie phishingowe z wynikami, 5 zgłoszeń w skrzynce
zgłoszeń, odznaki i XP. Organizację wskazuje konto jej administratora (`SEED_ORG_ADMIN_EMAIL`, ORG_ADMIN, organizacja ACTIVE). Adresy
kont: `imię.nazwisko.<4 znaki>@<zweryfikowana domena organizacji>` - fikcyjne skrzynki w PRAWDZIWEJ domenie (decyzja właściciela
2026-12-06). Działy z listy (Zarząd, IT, Sprzedaż, Księgowość, HR, Obsługa klienta) nie mogą mieć prawdziwych kont - inaczej seed odmawia
(menedżer przykładowy widziałby wyniki prawdziwych ludzi).

**Maile.** Sam seed nic nie wysyła (przypomnienia o terminach oznaczone jako wysłane, zgłoszenia jako zgłoszone administratorowi, kampanie
zakończone). Na adresy przykładowe pójdą jednak maile przy zwykłej pracy w panelu - jeśli domena ma skrzynkę zbierającą wszystko
(catch-all), trafią do prawdziwej osoby, a jeśli nie - odbiją się (szkodzi to reputacji nadawcy w MailerSend):
- kampania phishingowa z odbiorcami „wszyscy” albo działem przykładowym;
- nowe przypisanie kursu z terminem, zmiana terminu, dodanie kursu do ścieżki przykładowej (przypomnienia o terminach);
- reakcja „zaległości” w panelu ryzyka (cotygodniowy mail), jeśli ją włączysz;
- „Zapomniałem hasła” wpisane na adres przykładowy.

- Bez `--confirm` skrypt tylko wypisuje plan. Wspólne hasło do wszystkich kont przykładowych: z `SEED_DEMO_PASSWORD` (min. 12 znaków)
  albo losowe, wypisane **raz** w terminalu (nigdzie niezapisane - zanotuj je w menedżerze haseł). W repo nie ma żadnego hasła. Własne
  hasło podawaj bez wartości w poleceniu (`read -s SEED_DEMO_PASSWORD && export SEED_DEMO_PASSWORD`, potem `-e SEED_DEMO_PASSWORD`),
  żeby nie zostało w historii powłoki. Losowe trafia na wyjście kontenera - przy sterowniku logów innym niż `json-file`
  (`docker info --format '{{.LoggingDriver}}'`) zostaje w logach systemowych.
- Ponowne uruchomienie odmawia, jeśli dane już są. `--reset-password --confirm` - nowe hasło (unieważnia też sesje kont przykładowych);
  `--remove --confirm` - usunięcie kont przykładowych (z przypisaniami, wynikami, odznakami), kampanii i ścieżek z seeda. Zostają działy,
  zgłoszenia (bez autora) i migawki ryzyka.
- **Zanim dodasz prawdziwych ludzi do działów przykładowych** (import CSV dopasowuje dział po nazwie, edycja w zakładce Zespół), usuń dane
  przykładowe (`--remove --confirm`): kontrola działów działa tylko przy tworzeniu, a menedżer przykładowy ze wspólnym hasłem widziałby
  wyniki prawdziwych osób.
- Wymaga obrazu API zawierającego `apps/api/prisma/seed-demo-org.js` (po `pull`):

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm --no-deps \
  -e SEED_ORG_ADMIN_EMAIL=<adres administratora organizacji> \
  -e SEED_CONFIRM_TEST_ENVIRONMENT=yes-this-is-not-real-customer-data \
  migrate node apps/api/prisma/seed-demo-org.js --confirm
```

  Lokalnie (dev): `cd apps/api && SEED_ORG_ADMIN_EMAIL=... npx dotenv -e ../../.env -- node prisma/seed-demo-org.js --confirm`. Test skryptu:
  `apps/api/test/seed-demo-org.e2e-spec.ts`.

## 10. Wdrożenie modułu symulacji phishingowych (kroki)

Moduł jest w API i web od commitów `3743fa6`...`9fd7262`; poniżej to, co trzeba zrobić na środowisku. Wysyłka jest **domyślnie
zablokowana** (transport `none` na produkcji), więc do czasu wykonania kroków 1-4 kampanii nie da się uruchomić (409
`TRANSPORT_NOT_CONFIGURED`), a reszta platformy działa jak dotąd. Opis modułu: `docs/phishing-simulations.md`.

### Zmienne środowiskowe (`.env.prod`; wzór w `.env.prod.example`)

| Zmienna | Wartość na produkcji |
|---|---|
| `PHISHING_EMAIL_DOMAIN` | Własna domena nadawcy kampanii (np. `symulacje.twoja-domena.pl`), **osobna** od domeny `EMAIL_FROM` i hosta `FRONTEND_URL` (na produkcji API blokuje nakładanie się, także subdomeny). Klient edytuje tylko część lokalną adresu. |
| `PHISHING_MAIL_TRANSPORT` | `mailersend` (albo `smtp`). Puste = wysyłka zablokowana; `log` jest na produkcji zabroniony. Środowiska inne niż `development`/`test` (np. `staging`) są traktowane jak produkcja. |
| `PHISHING_MAILERSEND_API_TOKEN` | **Własny** token MailerSend dla symulacji (osobne konto/domena od poczty transakcyjnej). Identyczny z `MAILERSEND_API_TOKEN` jest odrzucany (`TOKEN_SHARED_WITH_TRANSACTIONAL`). |
| `PHISHING_SMTP_URL` | Tylko dla `smtp`: `smtp://` albo `smtps://user:hasło@host:port` (TLS wymuszony poza localhost). |
| `PHISHING_LANDING_BASE_URL` | Publiczny adres strony lądowania w linkach z maili (`https://...`, tylko origin); docelowo osobna domena niż aplikacja. Puste = `FRONTEND_URL`. |
| `RESULTS_CACHE_TTL_SECONDS` | Odświeżanie agregatów wyników symulacji (widok per dział, CSV agregatów, KPI): domyślnie `3600` (nie częściej niż raz na godzinę), `0` = wyłączone. Wymaga Redisa (rezerwa w pamięci procesu, gdy go brak). Nieprawidłowa wartość = `3600`. |

Bez zmian, ale teraz czytane także przez moduł: `NODE_ENV`, `EMAIL_FROM`, `FRONTEND_URL`, `MAILERSEND_API_TOKEN` (tylko do
sprawdzenia rozdziału od poczty transakcyjnej), `REDIS_URL` i `BACKGROUND_JOBS_ENABLED` (nie `false`: bez workera kampanie nie
wysyłają), `TRUST_PROXY=true`. Po zmianie `.env.prod`: `docker compose --env-file .env.prod -f docker-compose.prod.yml up -d`
(kontener `api` musi się przeładować).

### Kolejność

1. **DNS domeny nadawcy** (u dostawcy DNS domeny, dane z panelu MailerSend → Domains → wybrana domena):
   - **SPF** (TXT na domenie nadawcy): rekord z panelu dostawcy (np. `v=spf1 include:_spf.mlsend.com ~all`),
   - **DKIM** (CNAME/TXT `<selektor>._domainkey.<domena>`): dokładnie wartości z panelu,
   - **DMARC** (TXT `_dmarc.<domena>`): start od `v=DMARC1; p=none; rua=mailto:dmarc@twoja-domena.pl`, po stabilizacji
     zaostrzyć do `quarantine`,
   - (zalecane) rekord zwrotny/`Return-Path` z panelu, żeby SPF przechodził w trybie zestawionym.
   Poczekaj na status **Verified** w panelu MailerSend, sprawdź: `dig TXT <domena>`, `dig TXT _dmarc.<domena>`,
   `dig CNAME <selektor>._domainkey.<domena>`. Domena testowa `*.mlsender.net` służy tylko środowisku testowemu.
   **Środowisko testowe z jedną domeną próbną** (ta sama w `EMAIL_FROM` i `PHISHING_EMAIL_DOMAIN`): API na `NODE_ENV=production`
   blokuje nakładanie domen (`SENDER_DOMAIN_OVERLAPS_TRANSACTIONAL`), więc dopisz do `.env.prod`
   `PHISHING_ALLOW_SHARED_TRANSACTIONAL_DOMAIN=yes-this-is-a-test-environment` (dokładnie ta wartość; wyłącza tylko tę jedną
   kontrolę) oraz **drugi, osobny token** MailerSend w `PHISHING_MAILERSEND_API_TOKEN` (ten sam co `MAILERSEND_API_TOKEN` jest
   odrzucany: `TOKEN_SHARED_WITH_TRANSACTIONAL`). Na środowisku z prawdziwymi klientami tej zmiennej nie ustawiać.
2. **Domena strony lądowania** (zalecana osobna): w tunelu Cloudflare (sekcja 1) dodaj drugi **Public Hostname**
   (np. `verify.twoja-domena.pl` → `web:3000`) i ustaw `PHISHING_LANDING_BASE_URL=https://verify.twoja-domena.pl`. To ten sam
   kontener `web`, więc na tym hostname działa CAŁA aplikacja - w Cloudflare WAF dodaj regułę **Block** dla hosta lądowania i
   ścieżek poza `/t/*`, `/api/t/*` i `/_next/*` (favicon). Origin BFF liczy się po hoście żądania, więc strona lądowania
   działa na własnej domenie bez dodatkowej konfiguracji.
3. **Limit na brzegu (WAF/rate limiting) - WARUNEK STARTU:** Cloudflare → Security → WAF → Rate limiting rules dla ścieżek
   `/t/*` i `/api/t/*` (np. 120 żądań/min na adres, akcja Block na 10 minut). Limit w API (120/min na adres, IPv6 po /64) jest w
   pamięci procesu i nie zastępuje limitu brzegowego. Razem z tym: `TRUST_PROXY=true`, API bez wystawionych portów (sekcja 1),
   dostęp do logów dostępowych ograniczony (zawierają tokeny z linków).
4. **Migracje**: wykonuje usługa `migrate` przy `up -d` (sekcja 5). **Cała aplikacja wymaga PostgreSQL 15+**: złożone klucze
   obce `ON DELETE SET NULL (kolumna)` (moduły `phishing_*`, zgłoszenia, import pracowników) nie działają na starszych wersjach
   (RDS/Aurora: wersja silnika co najmniej 15); stack używa 16, a e2e w CI działa na 16. Moduł dodaje tabele `phishing_*` z RLS. Po wdrożeniu: `docker compose ... logs migrate` -
   migracje `phishing_templates`, `phishing_campaigns`, `phishing_tracking`, `phishing_tracking_lookup_sentinel`,
   `phishing_results` muszą być zastosowane.
5. **Weryfikacja konfiguracji**: zaloguj się jako ORG_ADMIN aktywnej organizacji i `GET /phishing/config` (albo kreator nowej
   kampanii): `configured: true`, `sendsRealMail: true`, poprawny `senderDomain` i `landingHost`; przy `configured: false` pole
   `reason` wskazuje przyczynę (`SENDER_DOMAIN_OVERLAPS_TRANSACTIONAL`, `TOKEN_SHARED_WITH_TRANSACTIONAL`, `SMTP_URL_MISSING`...).
6. **Próba na własnej skrzynce**: kampania z jednym odbiorcą (własne konto `ACTIVE`; wyniki zbiorcze wymagają >= 3 osób, ale do
   próby wystarczy 1) z wąskim oknem (10 minut). Sprawdź: mail dotarł (nie w spamie: nagłówki SPF/DKIM/DMARC = pass),
   link prowadzi na domenę lądowania, `/t/<token>` pokazuje stronę, po 2,5 s kliknięcie zostaje zapisane, po "Potwierdź" pojawia się
   lekcja i przypisuje się kurs. Potem anuluj kampanię testową. Na koniec kilka realnych skrzynek (Gmail, Outlook) przed
   pierwszą kampanią klienta.
7. **Monitoring po starcie**: `docker compose ... logs api | grep -i "phishing\|Wysyłka"` (kody `HTTP_*`, `TIMEOUT_UNKNOWN` = "niepewne"),
   licznik odbić i skarg w panelu MailerSend, alert przy wzroście skarg/bounce (reputacja domeny nadawcy).

### Rollback modułu

Wyłączenie wysyłki bez wycofywania obrazu: puste `PHISHING_MAIL_TRANSPORT` i `up -d` (nowe kampanie dostają 409
`TRANSPORT_NOT_CONFIGURED`; wysyłki już zaplanowane kończą się nieudane z kodem `NOT_CONFIGURED_*`, bez wysłania maila - najpierw
anuluj aktywne kampanie w panelu, żeby wyniki nie zawierały takich wpisów). Migracje są addytywne - wycofanie obrazu do sprzed
modułu nie wymaga cofania schematu (nowe tabele są ignorowane).

## 11. Wdrożenie potoku treści (audio narracji i zasoby modułów, Cloudflare R2)

Audio narracji (ElevenLabs) i zasoby modułów (obrazy scen, avatary) publikuje wyłącznie autor treści, ze swojej maszyny
(`npm run tts --prefix scripts/content`) - serwer aplikacji (`api`, `web`) nigdy nie woła ElevenLabs ani R2, zna tylko
`CONTENT_BASE_URL`. Opis narzędzia i formatu: `docs/content-pipeline.md` (D-060).

### Zmienne środowiskowe

| Zmienna | Gdzie | Wartość |
|---|---|---|
| `CONTENT_BASE_URL` | `.env.prod` (serwer) | `https://content.twoja-domena.pl` (publiczna domena R2 z kroku 1 niżej), konkretny origin, tylko https (D-053). |
| `ELEVENLABS_API_KEY`, `R2_*` | `scripts/content/.env.local` (**maszyna autora treści**, poza gitem) | Wzór: `scripts/content/.env.local.example`. Nigdy w `.env.prod`, w repo ani w CI. ID głosów (nie sekrety): `scripts/content/voices.json` (D-082). |

### Kolejność

1. **Bucket i publiczna domena R2** (panel Cloudflare, R2 → Create bucket): `unfooly-content`, region EEUR. R2 → bucket →
   Settings → Public access → Custom domain → `content.unfooly.com` (albo domena klienta). Poczekaj na aktywny certyfikat.
2. **Token API R2** (R2 → Manage API tokens → Create API token): uprawnienie **Object Read & Write**, ograniczone do
   bucketa `unfooly-content` (nigdy klucz kontowy z dostępem do wszystkich bucketów). Wpisz `R2_ACCOUNT_ID`,
   `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET=unfooly-content`, `R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`
   do `scripts/content/.env.local` **na maszynie autora treści** - nie na serwerze, nie w repo.
3. **Nagłówki odpowiedzi na domenie zasobów - WARUNEK przed pierwszą publikacją SVG:** Cloudflare → Rules → Transform
   Rules → Modify Response Header, dla `content.unfooly.com` (wszystkie ścieżki): dodaj
   `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` i `X-Content-Type-Options: nosniff`.
   To druga linia obrony lintu SVG (`docs/content-pipeline.md`) - bez niej otwarcie klucza R2 wprost w karcie przeglądarki
   mogłoby wykonać skrypt w źle zlintowanym/ręcznie wgranym pliku SVG.
4. **`CONTENT_BASE_URL`** w `.env.prod`: `https://content.unfooly.com` (domena z kroku 1). Po zmianie:
   `docker compose --env-file .env.prod -f docker-compose.prod.yml up -d` (kontener `web` musi się przeładować, CSP
   `img-src`/`media-src` czyta tę zmienną przy starcie, D-053).
5. **Pierwsza publikacja**: na maszynie autora treści `npm ci --prefix scripts/content`, potem dla modułu w
   `packages/content/modules/<slug>/`: `npm run tts --prefix scripts/content -- <slug> --storage r2 --yes` (audio) i
   `npm run tts --prefix scripts/content -- <slug> --assets --storage r2` (obrazy/avatary). Skrypt pyta o potwierdzenie
   (liczba narracji, znaki, szacowany czas ElevenLabs) - bez `--yes` interaktywnie.
6. **Weryfikacja**: otwórz w przeglądarce publiczny klucz audio (`https://content.unfooly.com/audio/<slug>/...mp3`) -
   odtwarza się; nagłówki odpowiedzi (DevTools → Network) zawierają `Cache-Control: public, max-age=31536000, immutable`
   i (na dowolnym kluczu w tej domenie) `X-Content-Type-Options: nosniff` oraz `Content-Security-Policy` z kroku 3.
   Otwórz moduł w odtwarzaczu (`/courses/...`) - narracja i obrazy ładują się z `content.unfooly.com`, bez naruszeń CSP w
   konsoli przeglądarki (`img-src`/`media-src` aplikacji, D-053).

### Rollback / zmiana zasobów

Pliki są niemutowalne (nazwa zawiera skrót treści) - nic nie trzeba wycofywać: `module.json` zmienionego modułu (nowa
wersja treści, D-051) po prostu przestaje wskazywać na stare klucze, które zostają w buckecie nieużywane. Sprzątanie
nieużywanych plików to świadoma, ręczna decyzja operatora (`R2Store` nigdy nie robi `DeleteObject`).

## Klasyczna alternatywa: Caddy

Zamiast tunelu można użyć Caddy (Let's Encrypt, porty 80/443 otwarte): w `.env.prod` ustaw
`COMPOSE_PROFILES=caddy`, podmień domeny w `Caddyfile` i uruchom jak wyżej. Nie łącz z tunelem.
