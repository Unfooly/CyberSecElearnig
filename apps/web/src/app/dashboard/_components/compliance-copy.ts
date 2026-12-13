import type { ComplianceNormCode } from '@/lib/dashboard-standing-types';
import { plural } from '@/lib/plural';

// Teksty karty „Zgodność i audyt” i pakietu dowodów (D-240). Zasady właściciela: piszemy „pomaga udokumentować”, „dowody szkoleń”; NIGDY
// „zapewnia zgodność”, „certyfikat zgodności”, „spełnia wymogi” - Unfooly nie ocenia zgodności, tylko zbiera dowody szkoleń. Pilnuje tego
// test „Zakazane sformułowania” w standing-cards.test.tsx (wzorce `FORBIDDEN_PHRASES`) na tekstach stąd i na wyrenderowanej karcie oraz
// stronie pakietu - także w zaprzeczeniu („nie jest certyfikatem zgodności” też jest zakazane).
// Podstawy prawne - DOKŁADNIE te, które podał właściciel (nie dopisuj innych artykułów bez decyzji).

export interface NormCopy {
  code: ComplianceNormCode;
  /** Etykieta na kafelku: UE / ISO / FIRMA. */
  tag: 'UE' | 'ISO' | 'FIRMA';
  /** Dłuższa etykieta w panelu szczegółów. */
  tagLong: string;
  name: string;
  /** Tytuł w panelu szczegółów. */
  title: string;
  /** „Czego wymaga” - z podstawą prawną. */
  requires: string;
  /** Krótkie odwołanie pod nazwą na karcie normy (D-314, makieta „new desig” Zgodność) - te same przepisy co w `requires`. */
  reference: string;
  /** Dodatek do „Co masz w Unfooly” dla tej normy (opcjonalny). */
  note?: string;
}

export const NORMS: NormCopy[] = [
  {
    code: 'NIS2',
    tag: 'UE',
    tagLong: 'UE · dyrektywa',
    name: 'NIS2 / KSC',
    title: 'NIS2 i ustawa o KSC',
    requires: 'Szkolenia kierownictwa oraz cyberhigiena i szkolenia pracowników (art. 20 ust. 2 i art. 21 ust. 2 lit. g dyrektywy NIS2).',
    reference: 'art. 20 ust. 2, art. 21 ust. 2 lit. g (szkolenia i świadomość)',
    // Linia „Kierownictwo: X z Y…” (D-241) - z danych API, w ComplianceCard (`ManagementLine`), nie stała.
  },
  {
    code: 'RODO',
    tag: 'UE',
    tagLong: 'UE · rozporządzenie',
    name: 'RODO',
    title: 'RODO',
    requires: 'Odpowiednie środki organizacyjne (art. 32) oraz działania zwiększające świadomość i szkolenia personelu (art. 39 ust. 1 lit. b).',
    reference: 'art. 32, art. 39 ust. 1 lit. b (szkolenia i świadomość)',
  },
  {
    code: 'ISO27001',
    tag: 'ISO',
    tagLong: 'ISO · norma',
    name: 'ISO 27001',
    title: 'ISO/IEC 27001:2022',
    requires: 'Załącznik A, zabezpieczenie 6.3: świadomość, edukacja i szkolenia w zakresie bezpieczeństwa informacji.',
    reference: 'załącznik A.6.3 (świadomość i edukacja)',
  },
  {
    code: 'DORA',
    tag: 'UE',
    tagLong: 'UE · rozporządzenie',
    name: 'DORA',
    title: 'DORA',
    requires: 'Programy podnoszenia świadomości w zakresie bezpieczeństwa ICT i szkolenia (art. 13 ust. 6).',
    reference: 'art. 13 ust. 6 (szkolenia ICT dla personelu)',
  },
  {
    code: 'INTERNAL',
    tag: 'FIRMA',
    tagLong: 'Polityka firmy',
    name: 'Polityka wewnętrzna',
    title: 'Polityka wewnętrzna',
    requires: 'Coroczne odświeżenie szkoleń według polityki firmy.',
    reference: 'coroczne odświeżenie szkoleń',
    note: 'Daty ukończeń w pakiecie pokazują, kto przeszedł szkolenie w ostatnich 12 miesiącach.',
  },
];

export const NORM_BY_CODE: Record<ComplianceNormCode, NormCopy> = Object.fromEntries(NORMS.map((norm) => [norm.code, norm])) as Record<ComplianceNormCode, NormCopy>;

export const IN_UNFOOLY =
  'Dowody szkoleń: ukończenia z datą dla każdej osoby, zbiorcze wyniki symulacji i ścieżki z certyfikatami (pakiet do druku lub PDF). Pomaga udokumentować szkolenia przed audytem.';

/**
 * Dymki „i” kafelka „Ukończenie szkoleń” i karty „Zgodność i audyt” (D-305): obie liczby zostają, jedno zdanie, czym się różnią
 * (np. 69% ukończonych przypisań przy 38% osób z kompletem).
 */
export const COMPLETION_VS_COMPLIANCE =
  'Odsetek ukończonych przypisań obowiązkowych (każde szkolenie liczy się osobno), a pasek w „Zgodność i audyt” liczy tylko osoby, które ukończyły wszystkie swoje obowiązkowe szkolenia, więc zwykle jest niższy.';
export const COMPLIANCE_VS_COMPLETION =
  'Pasek to odsetek osób, które ukończyły wszystkie swoje obowiązkowe szkolenia, a „Ukończenie szkoleń” u góry liczy każde przypisanie osobno, więc zwykle jest wyższe.';

export const SAME_SCOPE_NOTE = 'Ten sam zakres dla wszystkich norm - wybór zakresu per norma wkrótce.';

/** Zastrzeżenie sekcji zarządu w pakiecie dowodów (D-241) - widoczne też na wydruku. */
export const MANAGEMENT_EVIDENCE_NOTE = 'Listę kierownictwa ustala administrator organizacji (oznaczenie w zakładce Zespół); liczone są aktywne konta.';

/** Panel NIS2 (D-241): co znaczy pasek, a co linia kierownictwa. */
export const NIS2_BAR_NOTE = 'Pasek NIS2 dotyczy szkoleń wszystkich pracowników; szkolenie kierownictwa pokazuje osobno linia „Kierownictwo”.';

/** Linia kierownictwa w panelu NIS2 (D-241): X z Y osób z kierownictwa z ukończoną ścieżką zarządu. */
export function managementSummary(completed: number, people: number, pathName: string): string {
  // Czasownik zgadza się z X („1 z 5 osób ukończyła”, „3 z 5 ukończyły”, „5 z 7 ukończyło”).
  return `Kierownictwo: ${completed} z ${people} ${people === 1 ? 'osoby' : 'osób'} ${plural(completed, 'ukończyła', 'ukończyły', 'ukończyło')} ścieżkę „${pathName}”.`;
}

export const EVIDENCE_DISCLAIMER = 'Pakiet pomaga udokumentować szkolenia; nie jest oceną zgodności i nie zastępuje audytu.';

/**
 * Sformułowania zakazane przez właściciela (obietnica zgodności zamiast dowodów szkoleń) - ze wszystkimi odmianami i także w zaprzeczeniu:
 * „certyfikat(u/em) zgodności”, „zapewnia(my/ć) [pełną] zgodność”, „gwarantuje [pełną] zgodność”, „spełnia(my/ć) wymogi/wymagania”.
 * `\p{L}` z flagą `u`, nie `\w` - `\w` w JS nie obejmuje polskich liter, więc „zapewnić zgodność” czy „spełnić wymogi” by przeszły.
 */
export const FORBIDDEN_PHRASES: RegExp[] = [
  /certyfikat\p{L}*\s+zgodno/iu,
  /zapewni\p{L}*\s+(\S+\s+)?zgodno/iu,
  /gwaran\p{L}*\s+(\S+\s+)?zgodno/iu,
  /spełni\p{L}*\s+(wymog|wymagani)/iu,
];
