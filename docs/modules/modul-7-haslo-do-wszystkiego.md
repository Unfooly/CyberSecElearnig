# Moduł 7: „Hasła”

Slug `haslo-do-wszystkiego` (od tytułu odcinka filmu), tytuł modułu „Hasła”, kategoria `IT_HYGIENE`, tryb prosty (`simpleMode`,
schemaVersion 6), tylko PL, ok. 7 min. Wzorzec modułu 6 (D-315): jeden film → quiz na końcu → podsumowanie; decyzja D-323.

## 1. Źródło

Drugi odcinek animowanej serii YourCompany, „Hasło do wszystkiego” (2D, postacie Karol z marketingu, Paweł z IT i przestępca Gładki),
przygotowany przez właściciela poza repo tak jak odcinek 1: klatki w Google Flow, animacja w Google Vids, montaż w Remotion, głosy
ElevenLabs. Napisy są wpalone w obraz, a Paweł prowadzi odcinek jako lektor. Pytania i podsumowanie czyta też Paweł, tym samym głosem
(rola `pawel-it`, D-315). Blok wideo nie ma narracji.

## 2. Kolejność bloków

| Blok | Typ | Treść |
|---|---|---|
| `film` | VIDEO 3:24 | Gładki próbuje popularnych haseł do poczty Karola; w wyszukiwarce znajduje post o urodzinach psa Burka; wchodzi hasłem „Burek2019!”, pobiera arkusze z fakturami, numerami kont i hasłami zespołu; publikuje wpis na firmowym profilu; Paweł pokazuje, skąd wzięło się hasło; Karol ustawia hasło z trzech słów i liczby, a potem weryfikację dwuetapową; Gładki odbija się od logowania; 4 zasady na tablicy |
| `najsilniejsze` | QUIZ (3 hasła - limit trybu prostego) | które hasło jest najsilniejsze (trzy przypadkowe słowa i liczba) |
| `profil` | QUIZ (wielokrotny) | czego z publicznego profilu nie używać w haśle (4 poprawne; trzy przypadkowe słowa - błędna) |
| `karteczka` | QUIZ | gdzie trzymać hasło (menedżer haseł zatwierdzony przez IT) |
| `dwuetapowa` | QUIZ | co zatrzyma przestępcę, który zna hasło (weryfikacja dwuetapowa) |
| `kod` | QUIZ | „IT” prosi przez telefon o kod z SMS-a (nie podawać, oddzwonić na znany numer) |
| `podsumowanie` | SUMMARY | 5 zasad |

## 3. Zasoby

- Wideo: `assets/video/film.mp4` (H.264, 1080p, ok. 2 Mb/s, faststart, głośność -16 LUFS), publikowane do R2 (`--assets --storage r2`);
  plik poza repo (`.gitignore`), w repo tylko `assets.lock.json`.
- Ekrany w filmie (logowanie, poczta, wyszukiwarka, profil w sieci zawodowej) narysowane w Remotion: realistyczny układ na prośbę
  właściciela, ale bez cudzych nazw i logotypów, z fikcyjnymi adresami; nie są interaktywne (D-323).
- Okładki, miniatura i ilustracje pytań z kadrów filmu (bez wskazówek do odpowiedzi, D-147): start - Gładki przy laptopie (prawa połowa
  kadru), koniec - Paweł i Karol; warianty pionowe 1080×1350.
- Nazwy z filmu w rejestrze nazw fikcyjnych (`docs/content/MODULE-PLAYBOOK.md`, rozdział 8).
