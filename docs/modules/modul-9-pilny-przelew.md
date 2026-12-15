# Moduł 9: „Deepfake”

Slug `pilny-przelew` (od tytułu odcinka filmu), tytuł modułu „Deepfake”, kategoria `PHISHING_SOCIAL_ENGINEERING`, tryb prosty
(`simpleMode`, schemaVersion 6), tylko PL, ok. 7 min. Wzorzec modułów 6-8 (D-315, D-323, D-330): jeden film → quiz na końcu →
podsumowanie; decyzja D-343.

## 1. Źródło

Czwarty odcinek animowanej serii YourCompany, „Pilny przelew” (2D, postacie Ola, Karol, prezeska Krystyna, Paweł z IT i przestępca
Gładki), przygotowany przez właściciela poza repo tak jak odcinki 1-3: klatki w Google Flow, animacja w Google Vids, montaż
w Remotion, głosy ElevenLabs. Napisy są wpalone w obraz, a Paweł prowadzi odcinek jako lektor. Pytania i podsumowanie czyta też
Paweł (rola `pawel-it`, D-315). Blok wideo nie ma narracji.

Film pokazuje tylko, jak działa atak (krótkie publiczne nagranie wystarcza do podróbki, pośpiech + poufność + autorytet szefa,
telefon wtedy, gdy szefa nie da się złapać, celowo słaby obraz). Nie pokazuje żadnych narzędzi ani instrukcji: Gładki „wkłada”
nagranie do programu bez nazwy.

## 2. Kolejność bloków

| Blok | Typ | Treść |
|---|---|---|
| `film` | VIDEO 3:13 | Prezeska wylatuje w piątek; Gładki ćwiczy jej głos z nagrania webinaru; fałszywa prezeska na wideo prosi Olę o pilny, poufny przelew do kancelarii („pani Aleksandro”, „panie… Kamilu”); mail z numerem konta z `yourcompany-zarzad.pl`; Ola wysyła 186 400 zł; w poniedziałek prawdziwa prezeska nic nie wie; Paweł wylicza sygnały; ten sam piątek jeszcze raz: Ola wyłapuje „panią Aleksandrę” i „Kamila”, oddzwania na znany numer, prezeska na lotnisku potwierdza oszustwo; 4 zasady na tablicy; scena z lustrem |
| `rozmowa` | QUIZ | prezeska na wideo prosi o pilny, poufny przelew (zakończyć i oddzwonić na znany numer) |
| `sygnaly` | QUIZ (wielokrotny) | co nie grało w rozmowie (4 poprawne: pośpiech, „nikomu ani słowa”, „pani Aleksandro”, „pan Kamil”; sama kamera - błędna) |
| `nadawca` | QUIZ (3 adresy) | który adres nadawcy należy do firmy (`krystyna.lis@yourcompany.example`) |
| `zatwierdzenie` | QUIZ | kto zatwierdza nietypowy przelew (druga osoba wg procedury) |
| `po-przelewie` | QUIZ | przelew już poszedł (od razu bank i IT) |
| `podsumowanie` | SUMMARY | 5 zasad |

## 3. Zasoby

- Wideo: `assets/video/film.mp4` (H.264, 1080p, ok. 2 Mb/s, głośność -16 LUFS), publikowane do R2 (`--assets --storage r2`);
  plik poza repo (`.gitignore`), w repo tylko `assets.lock.json`.
- Ekrany w filmie (wideorozmowa, poczta, bankowość firmowa `bank-firmowy.example`) narysowane w Remotion: realistyczny układ jak
  w modułach 7 i 8, bez cudzych nazw i logotypów, wyłącznie wpalone w film (D-323, D-343). Numer konta celowo nieprawdziwy.
- Okładki, miniatura i ilustracje pytań z kadrów filmu bez napisów (bez wskazówek do odpowiedzi, D-147): start - Gładki przy
  mikrofonie z prezeską na monitorze, koniec - Paweł przy biurku; warianty pionowe 1080×1350.
- Nazwy z filmu w rejestrze nazw fikcyjnych (`docs/content/MODULE-PLAYBOOK.md`, rozdział 8).
