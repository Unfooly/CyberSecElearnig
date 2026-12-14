# Moduł 8: „Kody QR”

Slug `kod-na-ladzie` (od tytułu odcinka filmu), tytuł modułu „Kody QR”, kategoria `PHISHING_SOCIAL_ENGINEERING`, tryb prosty
(`simpleMode`, schemaVersion 6), tylko PL, ok. 6 min. Wzorzec modułów 6 i 7 (D-315, D-323): jeden film → quiz na końcu →
podsumowanie; decyzja D-330.

## 1. Źródło

Trzeci odcinek animowanej serii YourCompany, „Kod na ladzie” (2D, postacie Ola, Karol, Paweł z IT i przestępca Gładki),
przygotowany przez właściciela poza repo tak jak odcinki 1 i 2: klatki w Google Flow, animacja w Google Vids, montaż w Remotion,
głosy ElevenLabs. Napisy są wpalone w obraz, a Paweł prowadzi odcinek jako lektor. Pytania i podsumowanie czyta też Paweł
(rola `pawel-it`, D-315). Blok wideo nie ma narracji.

## 2. Kolejność bloków

| Blok | Typ | Treść |
|---|---|---|
| `film` | VIDEO 2:46 | Ola skanuje kod „Kawa -50% w aplikacji” na stacji, instaluje aplikację KawaPlus i zezwala na wszystkie uprawnienia; kod to naklejka Gładkiego przebranego za pracownika stacji; Karol dostaje mail „konto wygasa dziś” z kodem QR, skanuje go prywatnym telefonem i wpisuje hasło oraz kod na fałszywej stronie; Gładki wysyła ze skrzynki Karola fakturę z nowym numerem konta; Paweł tłumaczy, czemu oszuści lubią kody QR; ten sam poranek jeszcze raz: Ola zauważa naklejkę na naklejce, Karol klika „Zgłoś”; 4 zasady na tablicy |
| `adres` | QUIZ (3 adresy) | który adres naprawdę należy do firmy (`login.yourcompany.example`) |
| `mail` | QUIZ (wielokrotny) | co w mailu z kodem powinno zaniepokoić (4 poprawne; pora wysłania - błędna) |
| `aplikacja` | QUIZ | aplikacja do zniżek chce SMS-ów i mikrofonu (odmówić, usunąć, instalować ze sklepu) |
| `naklejka` | QUIZ | kod naklejony na inny kod (nie skanować, powiedzieć obsłudze / IT) |
| `zeskanowany` | QUIZ | hasło już wpisane na stronie z kodu (od razu dzwonić do IT) |
| `podsumowanie` | SUMMARY | 5 zasad |

## 3. Zasoby

- Wideo: `assets/video/film.mp4` (H.264, 1080p, ok. 2 Mb/s, głośność -16 LUFS), publikowane do R2 (`--assets --storage r2`);
  plik poza repo (`.gitignore`), w repo tylko `assets.lock.json`.
- Ekrany w filmie (aparat telefonu, uprawnienia aplikacji, poczta, strona logowania, skrzynka Gładkiego) narysowane w Remotion:
  realistyczny układ jak w module 7, bez cudzych nazw i logotypów, wyłącznie wpalone w film (D-323, D-330). Napis na stojaku
  z kodem nakładany w Remotion (przygotowanie pod wersję angielską).
- Okładki, miniatura i ilustracje pytań z kadrów filmu renderowanych bez napisów (bez wskazówek do odpowiedzi, D-147): start -
  stojak z naklejką i Gładki w kamizelce, koniec - Paweł przy biurku; warianty pionowe 1080×1350.
- Nazwy z filmu w rejestrze nazw fikcyjnych (`docs/content/MODULE-PLAYBOOK.md`, rozdział 8).
