# Moduł 6: „Faktura na piątek” (ransomware)

Slug `faktura-na-piatek`, kategoria `MALWARE`, tryb prosty (`simpleMode`, schemaVersion 6), tylko PL, ok. 9 min.

## 1. Źródło

Animowany film z serii YourCompany (2D, postacie Ola, Paweł z IT, Karol, Krystyna i przestępca Gładki), przygotowany przez właściciela
poza repo: klatki w Google Flow, animacja w Google Vids, montaż w Remotion, głosy ElevenLabs. Napisy są wpalone w obraz, film ma
własnego lektora (Paweł prowadzi odcinek), więc bloki modułu nie mają narracji.

Film jest pocięty na 5 aktów, po aktach 1-4 jest pytanie (wzorzec: film → quiz, jak moduł 5, ale przeplatany).

## 2. Kolejność bloków

| Blok | Typ | Treść |
|---|---|---|
| `akt1` | VIDEO 1:06 | piątek 15:47: Ola otwiera „fakturę” `.pdf.zip` od `faktury-transp0rt.com`; Paweł pokazuje czerwone flagi |
| `flagi` | QUIZ (wielokrotny) | co powinno było zaniepokoić Olę (4 poprawne, „faktura” w temacie - błędna) |
| `akt2` | VIDEO 0:47 | Gładki szyfruje przez weekend; w poniedziałek ekrany okupu, stoją ciężarówki |
| `okup` | QUIZ | co robisz najpierw przy ekranie okupu (odłączyć od sieci i dzwonić do IT) |
| `akt3` | VIDEO 1:25 | odłączanie kabli, sala spotkań (72 h na okup), Ola się przyznaje, kopia offline z szafki |
| `kopia`, `zaplata` | QUIZ ×2 | dlaczego kopia przetrwała; czy okup coś gwarantuje |
| `akt4` | VIDEO 0:51 | 4 zasady na tablicy, aktualizacje, Karol nie podłącza znalezionego pendrive'a |
| `pendrive` | QUIZ | pendrive „Wypłaty 2026” z parkingu |
| `akt5` | VIDEO 1:08 | ten sam piątek, ale Ola zatrzymuje się i zgłasza maila; spokojny poniedziałek |
| `podsumowanie` | SUMMARY | 5 zasad |

## 3. Zasoby

- Wideo: `assets/video/akt1-5.mp4` (H.264, 1080p, ok. 2 Mb/s, faststart), publikowane do R2 (`--assets --storage r2`); pliki poza
  repo (`.gitignore`), w repo tylko `assets.lock.json`.
- Okładki i miniatura z kadrów filmu: start - Gładki (prawa połowa kadru), koniec - obsada; warianty pionowe 1080×1350.
- Nazwy z filmu w rejestrze nazw fikcyjnych (`docs/content/MODULE-PLAYBOOK.md`, rozdział 8).
