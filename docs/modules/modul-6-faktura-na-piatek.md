# Moduł 6: „Ransomware”

Slug `faktura-na-piatek` (od tytułu odcinka filmu), tytuł modułu „Ransomware”, kategoria `MALWARE`, tryb prosty (`simpleMode`,
schemaVersion 6), tylko PL, ok. 9 min.

## 1. Źródło

Animowany film z serii YourCompany, odcinek „Faktura na piątek” (2D, postacie Ola, Paweł z IT, Karol, Krystyna i przestępca Gładki),
przygotowany przez właściciela poza repo: klatki w Google Flow, animacja w Google Vids, montaż w Remotion, głosy ElevenLabs. Napisy są
wpalone w obraz, film ma własnego lektora (Paweł prowadzi odcinek). Pytania i podsumowanie czyta też Paweł, tym samym głosem
(rola `pawel-it`, D-315 - wyjątek od D-218); blok wideo nie ma narracji.

Decyzja właściciela (2026-12-13): tytuł modułu „Ransomware”, quiz na końcu jak w innych modułach (wzorzec modułu 5: wideo → quiz →
podsumowanie), nie pytania między aktami.

## 2. Kolejność bloków

| Blok | Typ | Treść |
|---|---|---|
| `film` | VIDEO 5:12 | piątek 15:47: Ola otwiera „fakturę” `.pdf.zip` od `faktury-transp0rt.com`; weekendowe szyfrowanie; poniedziałek: ekrany okupu, odłączanie kabli, sala spotkań (72 h na okup), kopia offline z szafki; 4 zasady, aktualizacje, pendrive; ten sam piątek, ale Ola zgłasza maila |
| `flagi` | QUIZ (wielokrotny) | co powinno było zaniepokoić Olę (4 poprawne, „faktura” w temacie - błędna) |
| `okup` | QUIZ | co robisz najpierw przy ekranie okupu (odłączyć od sieci i dzwonić do IT) |
| `kopia` | QUIZ | dlaczego kopia przetrwała (odłączona od sieci) |
| `zaplata` | QUIZ | czy okup coś gwarantuje (nie) |
| `pendrive` | QUIZ | pendrive „Wypłaty 2026” z parkingu (nie podłączać, oddać do IT) |
| `podsumowanie` | SUMMARY | 5 zasad |

## 3. Zasoby

- Wideo: `assets/video/film.mp4` (H.264, 1080p, ok. 2 Mb/s, faststart, głośność -16 LUFS), publikowane do R2 (`--assets --storage r2`);
  plik poza repo (`.gitignore`), w repo tylko `assets.lock.json`.
- 2026-12-13, wersja 2 filmu (uwagi właściciela po scaleniu): krótsze ujęcia, w których Paweł ruszał ustami po końcu nagrania
  (sala spotkań, ostatnia wstawka przy biurku), kwestia Gładkiego „Jak to… mieli backup?” 0,5 s później; 5:16 → 5:12.
- Okładki, miniatura i ilustracje pytań z kadrów filmu (bez wskazówek do odpowiedzi, D-147): start - Gładki (prawa połowa kadru),
  koniec - obsada; warianty pionowe 1080×1350.
- Nazwy z filmu w rejestrze nazw fikcyjnych (`docs/content/MODULE-PLAYBOOK.md`, rozdział 8).
