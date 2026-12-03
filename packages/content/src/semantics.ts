import { z } from 'zod';
import { BLOCK_SCHEMAS, LIVE_CALL_HANG_UP, LIVE_CALL_REJECT, LIVE_CALL_SILENCE, SWIPE_VERDICTS, ServerBlock } from './blocks';
import { DEFAULT_CONTENT_LOCALE, V6_NOTE_KINDS, V6_VOICE_ROLES, hasLocaleShape, requiredItemIds } from './common';
import { collectPaths, localizedFieldPaths } from './introspect';
import { localesIn, localizeContent, localizedPaths, missingTranslations } from './localize';
import { ContentModule, ContentValidationError, MODULE_SCHEMA_VERSION, ResolvedModule, moduleSchema } from './module';
import { compileAnswerRegex, validateRegex } from './regex';
import { urlDomainMarks } from './url-marks';

/** Liczba kartek na tablicy z notatkami (ORDERING look notes, D-182) - tyle miejsc ma układ odtwarzacza (NotesBoard). */
const NOTES_BOARD_CARDS = 3;

// Walidacja semantyczna modułu (relacje między polami, których zod nie wyrazi w schemacie obiektu, kompilacja wzorców RE2).
// Kod tylko dla Node (patrz regex.ts): eksportowany z `@cyberszkolo/content/dist/node`.

function duplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) dup.add(id);
    seen.add(id);
  }
  return [...dup];
}

/**
 * Kształt rozmowy na żywo (LIVE_CALL, D-122) wystarczający do przejścia drzewa - zgodny z `ServerBlock` i z luźno typowanym `Block` w
 * apps/api. Krawędzie węzła ma jedna definicja (`liveCallEdges`) - tę samą czytają walidacja i ocena ścieżki odpowiedzi (`replayLiveCall`).
 */
export interface LiveCallLike {
  start: string;
  nodes: { id: string; choices: { id: string; next: string }[]; silence?: string; narration?: { voice?: string } }[];
  endings: { id: string; outcome?: string }[];
  infoChoices?: string[];
  /** Zakończenie po odrzuceniu połączenia na ekranie przychodzącym (`#id`, D-129). */
  reject?: string;
  /** Zakończenie po rozłączeniu się w trakcie rozmowy - dostępne w każdym węźle (`#id`, D-129). */
  hangUp?: string;
}
type LiveCallNodeLike = LiveCallLike['nodes'][number];

/** Zakończenie wskazane polem `reject` / `hangUp` (`#id` istniejącego zakończenia) albo null. */
function liveCallExit(block: LiveCallLike, target: string | undefined): string | null {
  if (typeof target !== 'string' || !target.startsWith('#')) return null;
  const ending = target.slice(1);
  return block.endings.some((candidate) => candidate?.id === ending) ? ending : null;
}

/** Cel krawędzi: zakończenie (`#id`) albo węzeł (id). */
export function liveCallTarget(next: string): { ending: string } | { node: string } {
  return next.startsWith('#') ? { ending: next.slice(1) } : { node: next };
}

/** Krawędzie węzła: odpowiedzi gracza i (gdy `allowSilence` i węzeł ją ma) cisza po upływie limitu. `step` - krok ścieżki odpowiedzi. */
export function liveCallEdges(node: LiveCallNodeLike, { allowSilence }: { allowSilence: boolean }): { step: string; next: string }[] {
  const choices = Array.isArray(node.choices) ? node.choices.map((choice) => ({ step: choice.id, next: choice.next })) : [];
  return allowSilence && typeof node.silence === 'string' ? [...choices, { step: LIVE_CALL_SILENCE, next: node.silence }] : choices;
}

/**
 * Przejście drzewa rozmowy po ścieżce odpowiedzi gracza (`choiceId` albo `silence`) od `start`. Zwraca zakończenie i przebyte odpowiedzi
 * albo null, gdy ścieżka nie zgadza się z grafem (nieznana odpowiedź w węźle, `silence` bez krawędzi albo niedozwolone, ścieżka kończy się
 * przed zakończeniem albo idzie dalej po nim) albo treść jest uszkodzona (obronnie - zapisana treść jest zwalidowana przy imporcie).
 * D-129: `reject` - jedyny krok ścieżki (połączenie odrzucone przed rozmową, gdy blok ma `reject`); `hangup` - ostatni krok w dowolnym
 * węźle (gdy blok ma `hangUp`), `hungUp: true` w wyniku (ocena zależy wtedy od tego, czy wcześniej oddano informację).
 */
export function replayLiveCall(
  block: LiveCallLike,
  path: readonly string[],
  { allowSilence }: { allowSilence: boolean },
): { ending: string; choices: string[]; hungUp?: boolean } | null {
  if (!Array.isArray(block.nodes) || !Array.isArray(block.endings) || !Array.isArray(path)) return null;
  if (path.length === 1 && path[0] === LIVE_CALL_REJECT) {
    const ending = liveCallExit(block, block.reject);
    return ending === null ? null : { ending, choices: [] };
  }
  let nodeId = block.start;
  const choices: string[] = [];
  for (let i = 0; i < path.length; i++) {
    const node = block.nodes.find((candidate) => candidate?.id === nodeId);
    if (!node) return null;
    const step = path[i];
    if (step === LIVE_CALL_HANG_UP) {
      const ending = liveCallExit(block, block.hangUp);
      return ending === null || i !== path.length - 1 ? null : { ending, choices, hungUp: true };
    }
    const edge = liveCallEdges(node, { allowSilence }).find((candidate) => candidate.step === step);
    if (!edge || typeof edge.next !== 'string') return null;
    if (step !== LIVE_CALL_SILENCE) choices.push(step);
    const target = liveCallTarget(edge.next);
    if ('ending' in target) {
      if (i !== path.length - 1 || !block.endings.some((ending) => ending?.id === target.ending)) return null;
      return { ending: target.ending, choices };
    }
    nodeId = target.node;
  }
  return null;
}

function liveCallErrors(block: LiveCallLike): string[] {
  const errors: string[] = [];
  const nodeIds = block.nodes.map((node) => node.id);
  const endingIds = block.endings.map((ending) => ending.id);
  for (const id of duplicates(nodeIds)) errors.push(`nodes: powtórzony identyfikator "${id}"`);
  for (const id of duplicates(endingIds)) errors.push(`endings: powtórzony identyfikator "${id}"`);
  for (const id of nodeIds.filter((id) => endingIds.includes(id))) errors.push(`"${id}": to samo id węzła i zakończenia`);
  const choiceIds = block.nodes.flatMap((node) => node.choices.map((choice) => choice.id));
  for (const id of duplicates(choiceIds)) errors.push(`nodes[].choices: powtórzony identyfikator odpowiedzi "${id}" (unikalne w całym bloku)`);
  if (choiceIds.includes(LIVE_CALL_SILENCE)) errors.push('nodes[].choices: id "silence" jest zarezerwowane (cisza po upływie limitu)');
  // D-129: odrzucenie połączenia i rozłączenie się to osobne kroki ścieżki - ich id nie mogą być id odpowiedzi; oba prowadzą do dobrego
  // zakończenia (odrzucenie i rozłączenie się to zawsze właściwa reakcja; rozłączenie PO oddaniu informacji serwer ocenia jako złe).
  for (const reserved of [LIVE_CALL_REJECT, LIVE_CALL_HANG_UP]) {
    if (choiceIds.includes(reserved)) errors.push(`nodes[].choices: id "${reserved}" jest zarezerwowane (odrzucenie połączenia / rozłączenie się)`);
  }
  for (const [field, target] of [['reject', block.reject], ['hangUp', block.hangUp]] as const) {
    if (target === undefined) continue;
    const ending = liveCallExit(block, target);
    if (ending === null) errors.push(`${field}: "${target}" - oczekiwane #id istniejącego zakończenia`);
    else if (block.endings.find((candidate) => candidate.id === ending)?.outcome !== 'good') errors.push(`${field}: zakończenie "${ending}" musi mieć outcome "good"`);
    // Zakończenie odrzucenia/rozłączenia jest jawnie dobre (pole `client` + reguła wyżej), więc nie może być celem zwykłej odpowiedzi ani
    // ciszy - inaczej krawędzie `next` do niego zdradzałyby klientowi dobre odpowiedzi mimo tasowania (code review D-129).
    else if (block.nodes.some((node) => liveCallEdges(node, { allowSilence: true }).some((edge) => edge.next === `#${ending}`))) {
      errors.push(`${field}: zakończenie "${ending}" nie może być celem odpowiedzi ani ciszy (osobne zakończenie dla odrzucenia/rozłączenia)`);
    }
  }
  if (!nodeIds.includes(block.start)) errors.push(`start: nieznany węzeł "${block.start}"`);
  for (const id of block.infoChoices ?? []) {
    if (!choiceIds.includes(id)) errors.push(`infoChoices: nieznana odpowiedź "${id}"`);
  }
  for (const id of duplicates(block.infoChoices ?? [])) errors.push(`infoChoices: powtórzony identyfikator "${id}"`);
  if (!block.endings.some((ending) => ending.outcome === 'good')) errors.push('endings: co najmniej jedno zakończenie z outcome "good"');

  const edges = (node: LiveCallNodeLike) => liveCallEdges(node, { allowSilence: true }).map((edge) => edge.next);
  block.nodes.forEach((node, i) => {
    const label = `nodes[${i}] (${node.id})`;
    if (node.narration && node.narration.voice === undefined) errors.push(`${label}.narration.voice: kwestia dzwoniącego wymaga roli głosu`);
    for (const next of edges(node)) {
      const target = liveCallTarget(next);
      if ('ending' in target ? !endingIds.includes(target.ending) : !nodeIds.includes(target.node)) {
        errors.push(`${label}: krawędź "${next}" prowadzi donikąd (id węzła albo #id zakończenia)`);
      }
    }
  });

  // Cykle i osiągalność: DFS od startu (kolory: 1 - na stosie, 2 - odwiedzony).
  const state = new Map<string, number>();
  const reachedEndings = new Set<string>();
  const visit = (id: string) => {
    const node = block.nodes.find((candidate) => candidate.id === id);
    if (!node) return;
    state.set(id, 1);
    for (const next of edges(node)) {
      const target = liveCallTarget(next);
      if ('ending' in target) {
        reachedEndings.add(target.ending);
        continue;
      }
      const seen = state.get(target.node);
      if (seen === 1) errors.push(`nodes (${id} → ${target.node}): cykl w rozmowie`);
      else if (seen === undefined) visit(target.node);
    }
    state.set(id, 2);
  };
  if (nodeIds.includes(block.start)) visit(block.start);
  for (const target of [block.reject, block.hangUp]) {
    const ending = liveCallExit(block, target);
    if (ending !== null) reachedEndings.add(ending);
  }
  for (const id of nodeIds.filter((id) => !state.has(id))) errors.push(`nodes: węzeł "${id}" nieosiągalny od start`);
  for (const id of endingIds.filter((id) => !reachedEndings.has(id))) errors.push(`endings: zakończenie "${id}" nieosiągalne`);

  // Bez limitu czasu (ustawienie konta, przełącznik przed połączeniem) krawędzi `silence` nie ma - dobre zakończenie musi być osiągalne
  // samymi odpowiedziami, inaczej gracz bez limitu nie mógłby zdobyć wyniku 1.
  const good = new Set(block.endings.filter((ending) => ending.outcome === 'good').map((ending) => ending.id));
  const seenByChoices = new Set<string>();
  const reachesGood = (id: string): boolean => {
    if (seenByChoices.has(id)) return false;
    seenByChoices.add(id);
    const node = block.nodes.find((candidate) => candidate.id === id);
    return !!node && liveCallEdges(node, { allowSilence: false }).some(({ next }) => {
      const target = liveCallTarget(next);
      return 'ending' in target ? good.has(target.ending) : reachesGood(target.node);
    });
  };
  if (good.size > 0 && nodeIds.includes(block.start) && !reachesGood(block.start)) {
    errors.push('endings: zakończenie "good" musi być osiągalne bez ciszy (gracz bez limitu czasu nie ma krawędzi silence)');
  }
  return errors;
}

/**
 * Kształt hotspotu SCENE_HOTSPOTS wystarczający do spłaszczenia (id, required, evidence, note, zagnieżdżona scena) -
 * strukturalnie zgodny zarówno z `ServerBlock`'s wariantem SCENE_HOTSPOTS (blocks.ts), jak i z luźno typowanym `Block`
 * w apps/api (evaluate.ts, client-view.ts), które NIE importują pełnych typów zod (unikają zależności od `zod` w API).
 */
export interface HotspotLike {
  id: string;
  required?: boolean;
  evidence?: boolean;
  note?: { text: string; kind?: string };
  media?: { kind?: string; scene?: { hotspots?: readonly HotspotLike[] } };
}

/**
 * Spłaszcza hotspoty SCENE_HOTSPOTS (zewnętrzne + WEWNĘTRZNE z `media.kind: 'scene'`, B-086/D-071) do JEDNEJ listy -
 * DZIELONA definicja między walidacją modułu (poniżej) a apps/api (liczenie dowodów, walidacja `visited`/`noted`):
 * jedno miejsce decyduje, co się liczy, żeby te dwie strony nigdy nie rozjechały się w tym, co uznają za "ten sam zbiór".
 * Zawsze dokładnie jeden poziom (innerHotspotSchema nie ma już własnego `media.kind: 'scene'`), więc bez rekurencji.
 */
export function flattenHotspots(hotspots: readonly HotspotLike[]): HotspotLike[] {
  return hotspots.flatMap((h) => [h, ...(h.media?.kind === 'scene' ? (h.media.scene?.hotspots ?? []) : [])]);
}

/**
 * Notatka i dowód. Dowód (evidence: true) musi mieć `note`. Od schemaVersion 3 KAŻDA notatka ma `kind` (ikona w notatniku; jedna reguła
 * zamiast "kind tylko przy dowodzie"); moduły w wersji 2 nie mają tego pola, więc są zwolnione.
 */
function evidenceErrors(
  label: string,
  item: { evidence?: boolean; note?: { text: string; kind?: string } },
  kindRequired: boolean,
): string[] {
  const errors: string[] = [];
  if (item.evidence === true && !item.note) errors.push(`${label}: evidence wymaga pola note`);
  if (item.note && !item.note.kind && kindRequired) errors.push(`${label}: note wymaga note.kind (ikona w notatniku)`);
  return errors;
}

/**
 * Kotwice kryteriów w makiecie maila (criteria[].target): spójność z treścią maila. link -> linkId istnieje w email.links (bez quote);
 * text -> quote jest fragmentem email.body (bez linkId); attachment -> mail ma załącznik; sender i subject bez dodatkowych pól;
 * dwa kryteria nie mogą mieć tej samej kotwicy (kliknięcie fragmentu zaznacza dokładnie jedno kryterium).
 */
function emailTargetErrors(block: Extract<ServerBlock, { type: 'EMAIL_ANALYSIS' }>): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  block.criteria.forEach((c, i) => {
    const t = c.target;
    if (!t) return;
    const label = `criteria[${i}].target`;
    if (t.kind === 'link') {
      if (!t.linkId || !block.email.links.some((l) => l.id === t.linkId)) errors.push(`${label}: link wymaga linkId istniejącego w email.links`);
      if (t.quote !== undefined) errors.push(`${label}: link nie ma quote`);
    } else if (t.kind === 'text') {
      if (!t.quote || !t.quote.trim() || !block.email.body.includes(t.quote)) errors.push(`${label}: quote musi być fragmentem email.body`);
      if (t.linkId !== undefined) errors.push(`${label}: text nie ma linkId`);
    } else {
      if (t.linkId !== undefined || t.quote !== undefined) errors.push(`${label}: ${t.kind} nie ma linkId ani quote`);
      if (t.kind === 'attachment' && !block.email.attachment) errors.push(`${label}: attachment wymaga email.attachment`);
    }
    const key = `${t.kind}:${t.linkId ?? ''}:${t.quote ?? ''}`;
    if (seen.has(key)) errors.push(`${label}: ta sama kotwica jest już użyta przez inne kryterium`);
    seen.add(key);
  });
  return errors;
}

/** Najwięcej wierszy-dowodów w jednej teczce - apps/api (evaluate.ts, `dossierAnswer`) używa tej samej stałej jako limitu `noted`. */
export const MAX_DOSSIER_EVIDENCE = 50;

export interface DossierRowLike {
  id: string;
  evidence?: boolean;
  note?: { text?: string; kind?: string };
  required?: boolean;
}

/**
 * Wiersze wszystkich dokumentów teczki (DOSSIER, D-083) w JEDNEJ liście - ta sama definicja dla walidacji modułu i apps/api
 * (liczenie dowodów, walidacja `noted`, notatki), jak flattenHotspots dla scen.
 */
export function flattenDossierRows(documents: readonly { rows?: readonly DossierRowLike[] }[]): DossierRowLike[] {
  return documents.flatMap((document) => [...(document.rows ?? [])]);
}

/**
 * Wiersze dokumentów teczki (DOSSIER) i konsoli przesłuchania (INTERROGATION.documents, D-118): komórki = kolumny, dowód z notatką,
 * notatka i `required` tylko przy dowodzie, `message` tylko przy zwykłej linijce.
 */
function dossierDocumentErrors(
  documents: readonly {
    columns: readonly string[];
    rows: readonly (DossierRowLike & { cells: readonly string[]; message?: string; link?: string })[];
    layout?: 'chat';
    self?: unknown;
  }[],
  kindRequired: boolean,
): string[] {
  const errors: string[] = [];
  documents.forEach((document, d) => {
    // Czat (D-178): komórki to [godzina, autor, treść] - inna liczba kolumn dałaby puste albo ucięte dymki; `self` ma sens tylko w czacie.
    // Tu, a nie w DOSSIER: ten sam kształt dokumentu ma konsola przesłuchania (INTERROGATION.documents).
    if (document.layout === 'chat' && document.columns.length !== 3) errors.push(`documents[${d}]: layout "chat" wymaga 3 kolumn [godzina, autor, treść]`);
    if (document.self !== undefined && document.layout !== 'chat') errors.push(`documents[${d}]: self tylko z layout "chat"`);
    document.rows.forEach((row, r) => {
      const label = `documents[${d}].rows[${r}]`;
      if (row.cells.length !== document.columns.length) {
        errors.push(`${label}: liczba komórek (${row.cells.length}) różna od liczby kolumn (${document.columns.length})`);
      }
      errors.push(...evidenceErrors(label, row as { evidence?: boolean; note?: { text: string; kind?: string } }, kindRequired));
      // Zwykła linijka nie trafia do notatnika (zakreślenie pokazuje tylko "zwykłą operację") - notatka bez evidence byłaby martwa.
      if (row.note && row.evidence !== true) errors.push(`${label}: note bez evidence: true nigdy nie trafi do notatnika`);
      if (row.required === true && row.evidence !== true) errors.push(`${label}: required dotyczy wyłącznie wierszy-dowodów`);
      // Wiersz-dowód ma stały komunikat („Zakreślone…”) - własny message byłby martwy.
      if (row.message !== undefined && row.evidence === true) errors.push(`${label}: message dotyczy wyłącznie zwykłych linijek`);
      // Fragment wiadomości pokazany jak link (D-192): tylko w czacie i tylko jako fragment treści wiadomości (ostatnia komórka).
      if (row.link !== undefined) {
        if (document.layout !== 'chat') errors.push(`${label}: link tylko z layout "chat"`);
        else if (!row.link.trim() || !(row.cells[row.cells.length - 1] ?? '').includes(row.link)) errors.push(`${label}: link musi być fragmentem treści wiadomości`);
      }
    });
  });
  return errors;
}

/** Element bloku, który może dopisać notatkę (klucz `<blockId>.<id>`). */
export interface NoteItemLike {
  id: string;
  evidence?: boolean;
  note?: { text?: string; kind?: string };
  /**
   * Dowód ukryty do zebrania (sprzeczność przesłuchania D-118, obszar OSINT D-120) - znacznik semantyczny: KTÓRY to element, klient
   * nie wie, dopóki go nie zbierze. Od D-130 (stały mianownik, decyzja właściciela) licznik dowodów liczy te elementy do sumy od startu,
   * więc ich LICZBA jest jawna (ile kwestii kłamie, ile obszarów OSINT jest poprawnych); żaden kod produkcyjny nie czyta już tego pola.
   */
  hidden?: boolean;
}

interface InterrogationLineLike {
  id: string;
  fragment?: { evidence?: boolean; note?: NoteItemLike['note'] };
  contradiction?: { note?: NoteItemLike['note'] };
}

/**
 * Elementy bloku, które mogą dopisać notatkę: hotspoty (spłaszczone), pytania dialogu, kryteria maila, wiersze teczki, dowody nagrania,
 * kwestie przesłuchania (fragment, sprzeczność - dowód po podważeniu) i wiersze jego konsoli. JEDNA definicja dla walidacji modułu
 * (`refutedBy` wskazuje dowód z wcześniejszego bloku) i apps/api (treść notatek, licznik dowodów). Luźne typy - apps/api nie importuje
 * pełnych typów zod.
 */
export function noteItemsOf(block: { type: string } & Record<string, unknown>): NoteItemLike[] {
  switch (block.type) {
    case 'SCENE_HOTSPOTS':
      return Array.isArray(block.hotspots) ? flattenHotspots(block.hotspots as HotspotLike[]) : [];
    case 'DIALOGUE':
      return Array.isArray(block.questions) ? (block.questions as NoteItemLike[]) : [];
    case 'EMAIL_ANALYSIS':
      return Array.isArray(block.criteria) ? (block.criteria as NoteItemLike[]) : [];
    case 'DOSSIER':
      return Array.isArray(block.documents) ? flattenDossierRows(block.documents as { rows?: DossierRowLike[] }[]) : [];
    case 'CALL_RECORDING':
      // Każdy wpis `evidence` jest dowodem (notatka po trafieniu flagi jego segmentu).
      return Array.isArray(block.evidence) ? (block.evidence as NoteItemLike[]).map((item) => ({ id: item.id, evidence: true, note: item.note })) : [];
    case 'INTERROGATION': {
      const questions = Array.isArray(block.questions) ? (block.questions as { lines?: InterrogationLineLike[] }[]) : [];
      const lines = questions.flatMap((question) =>
        (question.lines ?? []).flatMap((line): NoteItemLike[] =>
          line.fragment
            ? [{ id: line.id, evidence: line.fragment.evidence, note: line.fragment.note }]
            : line.contradiction
              ? [{ id: line.id, evidence: true, note: line.contradiction.note, hidden: true }]
              : [],
        ),
      );
      const rows = Array.isArray(block.documents) ? flattenDossierRows(block.documents as { rows?: DossierRowLike[] }[]) : [];
      return [...lines, ...rows];
    }
    case 'OSINT_SPOT':
      // OSINT (D-120): dowodem jest użyty obszar z notatką (notatka po ocenie, gdy gracz go zaznaczył). Ukryty do zebrania (jak sprzeczność,
      // D-118) - które obszary, klient nie wie; od D-130 ich LICZBA jest w sumie licznika od startu (świadomie - patrz `hidden`).
      return Array.isArray(block.spots)
        ? (block.spots as (NoteItemLike & { used?: boolean })[])
            .filter((spot) => spot.used === true && spot.note)
            .map((spot) => ({ id: spot.id, evidence: true, note: spot.note, hidden: true }))
        : [];
    default:
      return [];
  }
}

// Sloty sceny odprawy (D-084): które rodzaje kroku mogą je mieć - zadania sprawy są w karcie (caseFile), dane gracza na legitymacji.
const BRIEFING_SLOT_KINDS: Record<string, string> = { tasks: 'caseFile', name: 'badge', number: 'badge', photo: 'badge' };

interface BriefingSceneLike {
  kind: string;
  image?: string;
  closedImage?: string;
  hotspot?: { id: string; x: number; y: number; w: number; h: number };
  openHotspot?: { id: string; x: number; y: number; w: number; h: number };
  slots?: Partial<Record<string, { x: number; y: number; w: number; h: number }>>;
  tasks?: unknown[];
  portrait?: Omit<BriefingSceneLike, 'kind' | 'tasks' | 'portrait'>;
}

/**
 * Grafika kroku odprawy (D-084): prostokąty w granicach sceny (x + w <= 100, y + h <= 100 - schemat pilnuje tylko 0-100 każdego pola),
 * każde pole sceny wymaga obrazu tła, `closedImage` (tylko caseFile - schemat) zawsze z hotspotem (klik otwiera teczkę), sloty zgodne z
 * rodzajem kroku. Istnienie plików obrazów sprawdza potok zasobów (scripts/content, --assets: plik w assets/ modułu).
 */
function briefingSceneErrors(label: string, step: BriefingSceneLike): string[] {
  const errors: string[] = [];
  const inScene = (name: string, rect: { x: number; y: number; w: number; h: number }) => {
    if (rect.x + rect.w > 100 || rect.y + rect.h > 100) errors.push(`${label}.${name}: prostokąt wychodzi poza scenę (x + w i y + h najwyżej 100)`);
  };
  const needsImage = (name: string) => errors.push(`${label}.${name} wymaga pola image (obrazu sceny kroku)`);
  // closedImage w scenie poziomej istnieje tylko w schemacie kroku caseFile (inne kroki odrzuca .strict()); w wariancie pionowym schemat
  // dopuszcza je przy każdym kroku, a odrzuca je dopiero zgodność ze sceną poziomą niżej (portrait).
  if (step.closedImage !== undefined) {
    if (step.image === undefined) needsImage('closedImage');
    if (step.hotspot === undefined) errors.push(`${label}.closedImage wymaga hotspotu (klik otwiera teczkę)`);
  }
  if (step.hotspot) {
    if (step.image === undefined) needsImage('hotspot');
    inScene('hotspot', step.hotspot);
  }
  // openHotspot (tylko caseFile - schemat): klik w otwarte akta; ma sens wyłącznie przy dwóch fazach (closedImage).
  if (step.openHotspot) {
    if (step.closedImage === undefined) errors.push(`${label}.openHotspot wymaga closedImage (dwie fazy teczki)`);
    inScene('openHotspot', step.openHotspot);
  }
  for (const [slot, rect] of Object.entries(step.slots ?? {})) {
    if (!rect) continue;
    if (step.image === undefined) needsImage(`slots.${slot}`);
    if (BRIEFING_SLOT_KINDS[slot] !== step.kind) errors.push(`${label}.slots.${slot}: dotyczy wyłącznie kroku ${BRIEFING_SLOT_KINDS[slot]}`);
    if (slot === 'tasks' && !(step.tasks && step.tasks.length > 0)) errors.push(`${label}.slots.tasks wymaga listy tasks`);
    inScene(`slots.${slot}`, rect);
  }
  // Wariant pionowy (D-098): te same zasady co scena pozioma (rekurencyjnie) plus zgodność z nią - odtwarzacz w pionie korzysta
  // WYŁĄCZNIE z pól portrait, więc każdy przedmiot i slot sceny poziomej musi mieć odpowiednik (inaczej w pionie zniknęłoby jedyne
  // przejście dalej albo dane gracza), a pionowa nie może mieć niczego ponad poziomą.
  if (step.portrait) {
    const p = step.portrait;
    if (step.image === undefined) errors.push(`${label}.portrait wymaga sceny poziomej (image)`);
    errors.push(...briefingSceneErrors(`${label}.portrait`, { kind: step.kind, tasks: step.tasks, ...p }));
    const pairs: [string, unknown, unknown][] = [
      ['closedImage', step.closedImage, p.closedImage],
      ['hotspot', step.hotspot, p.hotspot],
      ['openHotspot', step.openHotspot, p.openHotspot],
    ];
    for (const [name, landscape, portrait] of pairs) {
      if ((landscape === undefined) !== (portrait === undefined)) errors.push(`${label}.portrait.${name}: musi być tam, gdzie w scenie poziomej (i tylko tam)`);
    }
    // Ten sam przedmiot w obu orientacjach - to samo id (np. przyszła telemetria po id nie może rozjechać się między wariantami).
    for (const name of ['hotspot', 'openHotspot'] as const) {
      const landscapeId = step[name]?.id;
      const portraitId = p[name]?.id;
      if (landscapeId !== undefined && portraitId !== undefined && landscapeId !== portraitId) {
        errors.push(`${label}.portrait.${name}.id: "${portraitId}" zamiast "${landscapeId}" (jak w scenie poziomej)`);
      }
    }
    const landscapeSlots = Object.keys(step.slots ?? {}).sort().join(',');
    const portraitSlots = Object.keys(p.slots ?? {}).sort().join(',');
    if (landscapeSlots !== portraitSlots) errors.push(`${label}.portrait.slots: te same sloty co scena pozioma (${landscapeSlots || 'brak'})`);
  }
  return errors;
}

/** `required` jawnie ustawione co najmniej na jednym elemencie musi zostawiać co najmniej jeden element wymagany (przy obu sposobach wygrywa `required`). */
function checkRequiredFlags(label: string, items: { required?: boolean }[], errors: string[]) {
  if (!items.some((item) => item.required !== undefined)) return;
  if (!items.some((item) => item.required === true)) errors.push(`${label}: co najmniej jeden element musi mieć required: true`);
}

/** Telefon ze sceny (DOSSIER.phone - D-181, DIALOGUE.phone - D-184): wariant pionowy w komplecie, ekran w obrębie grafiki. */
function phoneErrors(phone: {
  screen: { x: number; y: number; width: number; height: number };
  imagePortrait?: string | Record<string, string>;
  screenPortrait?: { x: number; y: number; width: number; height: number };
}): string[] {
  const errors: string[] = [];
  if ((phone.imagePortrait === undefined) !== (phone.screenPortrait === undefined)) errors.push('phone: imagePortrait i screenPortrait podaje się razem');
  for (const [name, rect] of [['screen', phone.screen], ['screenPortrait', phone.screenPortrait]] as const) {
    if (rect && (rect.x + rect.width > 100 || rect.y + rect.height > 100 || rect.width <= 0 || rect.height <= 0)) {
      errors.push(`phone.${name}: prostokąt ekranu poza grafiką`);
    }
  }
  return errors;
}

// Pola dostępne dopiero od schemaVersion 3 (moduł w wersji 2 ich nie używa). Ścieżki względem bloku: `a.b`, `a[].b`.
const V3_FEATURES = ['hotspots[].evidence', 'hotspots[].note', 'hotspots[].required', 'questions[].evidence', 'questions[].required',
  'questions[].lines', 'questions[].note.kind', 'character.avatar', 'criteria[].evidence', 'criteria[].note.kind', 'criteria[].target', 'email.date', 'email.attachment'];

// Pola dostępne dopiero od schemaVersion 4 (poziom bloku; metadane modułu - subtitle/level/objectives - i blok NARRATIVE mają
// osobne sprawdzenie w parseModule, bo nie są ścieżkami WEWNĄTRZ bloku). `hotspots[].media` obejmuje też zagnieżdżoną
// scenę (każda ścieżka `hotspots[].media.scene.hotspots[].*` zaczyna się od tego samego prefiksu - jeden wpis wystarcza,
// featuresUsed dopasowuje po prefiksie, nie dokładnym stringu).
const V4_FEATURES = ['character.opening', 'reactions.complete', 'reactions.result', 'email.to', 'hotspots[].action', 'hotspots[].media'];

// schemaVersion 5: blok BRIEFING w całości (z zadaniami sprawy) ma osobne sprawdzenie w parseModule (jak blok NARRATIVE i
// subtitle/level/objectives przy v4). Pola WEWNĄTRZ innych bloków z v5 (D-082): nagranie media audio z
// potoku TTS (`media.narration`, także w zagnieżdżonej scenie) i rola głosu `voice` w KAŻDEJ narracji (dowolna ścieżka
// kończąca się na `narration.voice`/`Narration.voice` - dlatego osobna funkcja, nie lista prefiksów jak v3/v4).
export function v5FeaturesUsed(block: ServerBlock): string[] {
  const paths = collectPaths(block);
  const used: string[] = [];
  if (paths.some((path) => /(^|\.)media\.narration(\.|$)/.test(path))) used.push('media.narration');
  if (paths.some((path) => /[nN]arration\.voice$/.test(path))) used.push('narration.voice');
  // Okienka easter egga (D-100): `outro` jest wymagane i występuje tylko w media.kind "popups".
  if (paths.some((path) => /(^|\.)media\.outro$/.test(path))) used.push('media.popups');
  return used;
}

/**
 * Okienka easter egga (D-100) to nie dowód: hotspot z media.kind "popups" nie ma evidence ani note i nie jest wymagany (znalezienie
 * go nie może być warunkiem ukończenia bloku ani zmieniać licznika dowodów).
 */
function popupsHotspotErrors(label: string, h: { media?: { kind: string }; evidence?: boolean; note?: unknown; required?: boolean }): string[] {
  if (h.media?.kind !== 'popups') return [];
  return h.evidence !== undefined || h.note !== undefined || h.required === true
    ? [`${label}: okienka (media.kind "popups") nie są dowodem - bez evidence, note i required: true`]
    : [];
}

/**
 * Media audio (D-082): dokładnie jedno z `audioUrl` (plik z --assets) / `narration` (nagranie z potoku TTS); `transcript` tylko
 * przy `audioUrl` - przy `narration` transkrypcją jest `narration.text` (jeden tekst, bez rozjazdu dwóch kopii).
 */
function audioMediaErrors(label: string, media: { kind: string; audioUrl?: string; transcript?: string; narration?: unknown } | undefined): string[] {
  if (media?.kind !== 'audio') return [];
  const errors: string[] = [];
  if ((media.audioUrl === undefined) === (media.narration === undefined)) errors.push(`${label}.media: audio wymaga dokładnie jednego z pól audioUrl/narration`);
  if (media.audioUrl !== undefined && media.transcript === undefined) errors.push(`${label}.media: audioUrl wymaga transcript`);
  if (media.narration !== undefined && media.transcript !== undefined) errors.push(`${label}.media: przy narration transkrypcją jest narration.text (bez transcript)`);
  return errors;
}

function featuresUsed(block: ServerBlock, features: string[]): string[] {
  const paths = new Set(collectPaths(block));
  return features.filter((feature) => [...paths].some((path) => path === feature || path.startsWith(`${feature}.`) || path.startsWith(`${feature}[]`)));
}

/** Pola z wersji 3 użyte w bloku (do sprawdzenia względem deklarowanego schemaVersion). */
export function v3FeaturesUsed(block: ServerBlock): string[] {
  return featuresUsed(block, V3_FEATURES);
}

/** Pola z wersji 4 użyte w bloku. */
export function v4FeaturesUsed(block: ServerBlock): string[] {
  return featuresUsed(block, V4_FEATURES);
}

// Typy bloków, których wynik jest wyliczany 0-1 (evaluate.ts) - jedyne, którym wolno mieć `reactions.result`. Pozostałe typy
// (eksploracyjne, VIDEO, NARRATIVE...) nie mają wyniku do progowania; dla nich zostaje wyłącznie `reactions.complete`.
// Eksportowane: apps/api (evaluate.ts, pickReaction) wybiera pasujący wpis reactions.result tą samą regułą, którą tu walidujemy.
export const SCORED_BLOCK_TYPES = [
  'QUIZ',
  'BRANCHING_SCENARIO',
  'EMAIL_ANALYSIS',
  'ORDERING',
  'TEXT_INPUT_GUIDED',
  'CALL_RECORDING',
  'INTERROGATION',
  'OSINT_SPOT',
  'LIVE_CALL',
  'SWIPE_SORT',
] as const;
// TEXT_INPUT_GUIDED: wynik binarny (poprawnie / po wyczerpaniu prób) - reakcje po `when`. Reszta: wynik 0-1 - reakcje po `minScore`.
export const WHEN_BASED_TYPES = new Set<string>(['TEXT_INPUT_GUIDED']);

/**
 * `reactions.result` (schemaVersion 4): tylko na blokach ocenianych (SCORED_BLOCK_TYPES); TEXT_INPUT_GUIDED używa `when`
 * (co najwyżej jeden wpis 'correct' i jeden 'incorrect'), reszta `minScore` (malejąco, bez duplikatów - pierwszy pasujący wpis
 * wygrywa, więc rosnąca/płaska lista uczyniłaby dalsze wpisy nieosiągalnymi).
 */
function reactionErrors(block: ServerBlock): string[] {
  const result = block.reactions?.result;
  if (!result) return [];
  const errors: string[] = [];
  if (!(SCORED_BLOCK_TYPES as readonly string[]).includes(block.type)) {
    errors.push(`reactions.result: nieprawidłowe dla bloku typu ${block.type} (brak wyniku 0-1 do progowania)`);
    return errors;
  }
  if (WHEN_BASED_TYPES.has(block.type)) {
    result.forEach((entry, i) => {
      if (entry.when === undefined) errors.push(`reactions.result[${i}]: dla TEXT_INPUT_GUIDED każdy wpis musi mieć "when"`);
    });
    const whens = result.map((entry) => entry.when).filter((w): w is 'correct' | 'incorrect' => w !== undefined);
    for (const dup of duplicates(whens)) errors.push(`reactions.result: powtórzone "when": "${dup}"`);
  } else {
    result.forEach((entry, i) => {
      if (entry.minScore === undefined) errors.push(`reactions.result[${i}]: dla ${block.type} każdy wpis musi mieć "minScore"`);
    });
    // Indeksy ORYGINALNE z result[] (nie skondensowanej listy samych minScore) - komunikat ma wskazywać prawdziwą pozycję
    // wpisu, także gdy któryś wcześniejszy wpis nie miał minScore wcale (błąd wyżej).
    const scores = result.map((entry, i) => [i, entry.minScore] as const).filter((pair): pair is [number, number] => pair[1] !== undefined);
    for (let k = 1; k < scores.length; k += 1) {
      const [i, score] = scores[k];
      if (score >= scores[k - 1][1]) errors.push(`reactions.result[${i}]: lista minScore musi być malejąca (pierwszy pasujący wpis wygrywa)`);
    }
  }
  return errors;
}

/** Zwraca listę błędów semantycznych bloku (pusta = OK). */
export function validateBlockSemantics(block: ServerBlock, schemaVersion: number = MODULE_SCHEMA_VERSION): string[] {
  const errors: string[] = [...reactionErrors(block)];
  const kindRequired = schemaVersion >= 3;
  const checkUnique = (label: string, ids: string[]) => {
    for (const id of duplicates(ids)) errors.push(`${label}: powtórzony identyfikator "${id}"`);
  };
  const checkSubset = (label: string, required: string[] | undefined, ids: string[]) => {
    for (const id of required ?? []) {
      if (!ids.includes(id)) errors.push(`${label}: nieznany identyfikator "${id}"`);
    }
  };

  switch (block.type) {
    case 'VIDEO': {
      // D-159: zewnętrzny adres (`url`) albo plik z potoku zasobów (`src`) - dokładnie jedno; plakat tylko przy pliku z potoku.
      if ((block.url === undefined) === (block.src === undefined)) errors.push('dokładnie jedno z pól url/src');
      if (block.poster !== undefined && block.src === undefined) errors.push('poster: tylko przy wideo z potoku zasobów (src)');
      break;
    }
    case 'QUIZ':
    case 'BRANCHING_SCENARIO': {
      block.options.forEach((option, i) => {
        const marks = Number(option.correct !== undefined) + Number(option.outcome !== undefined);
        if (marks !== 1) errors.push(`options[${i}]: dokładnie jedno z pól correct/outcome`);
        if (block.type === 'QUIZ' && option.outcome !== undefined) errors.push(`options[${i}]: QUIZ używa "correct"`);
        if (block.type === 'BRANCHING_SCENARIO' && option.correct !== undefined) {
          errors.push(`options[${i}]: BRANCHING_SCENARIO używa "outcome"`);
        }
      });
      const correct = block.options.filter((o) => o.correct === true || o.outcome === 'correct').length;
      if (correct < 1) errors.push('options: brak poprawnej opcji');
      // Pytanie na fałszywej stronie na pulpicie (D-190): oprawa to komplet - adres w pasku, strona pod pytaniem i tło pulpitu.
      if (block.type === 'QUIZ') {
        const pageFields = { markUrl: block.markUrl, page: block.page, background: block.background };
        for (const [field, value] of Object.entries(pageFields)) {
          if (block.frame === 'monitor' && value === undefined) errors.push(`frame: monitor wymaga ${field}`);
          if (block.frame !== 'monitor' && value !== undefined) errors.push(`${field}: tylko z frame: monitor`);
        }
        // W pasku adresu domena jest zaznaczona tą samą regułą co w zadaniu z domeną (D-181) - adres musi dać się rozłożyć.
        if (block.markUrl !== undefined && urlDomainMarks(block.markUrl) === null) {
          errors.push('markUrl: adres, którego reguła „pierwszy pojedynczy /, druga . w lewo” nie rozkłada poprawnie (brak ukośnika lub kropek, port, ?, #, @, domena typu com.pl)');
        }
        if (block.backgroundScreen !== undefined) {
          const rect = block.backgroundScreen;
          if (block.background === undefined) errors.push('backgroundScreen: wymaga background');
          if (rect.x + rect.width > 100 || rect.y + rect.height > 100 || rect.width <= 0 || rect.height <= 0) {
            errors.push('backgroundScreen: prostokąt ekranu poza grafiką');
          }
        }
        // Wielokrotny wybór ma własny wygląd (tryb prosty, D-158) - nie łączy się z tą oprawą.
        if (block.frame === 'monitor' && block.multiple === true) errors.push('frame: monitor nie łączy się z multiple');
        // Ilustracja obok pytania (D-200) to inny układ niż oprawa monitora - jedno albo drugie.
        if (block.frame === 'monitor' && block.illustration !== undefined) errors.push('illustration: nie łączy się z frame: monitor');
      }
      break;
    }
    case 'NARRATIVE': {
      // Ilustracja na cały obszar (D-210) - bez ilustracji nie ma czego rozciągać.
      if (block.illustrationLayout === 'cover' && block.illustration === undefined) errors.push('illustrationLayout: cover wymaga illustration');
      // Układ 'fill' (PlayerStage) nie pokazuje paska podpowiedzi - podpowiedź bloku zginęłaby po cichu (code review D-210).
      if (block.illustrationLayout === 'cover' && (block.tip !== undefined || block.mascot !== undefined || block.reactions !== undefined)) {
        errors.push('illustrationLayout: cover nie łączy się z tip, mascot ani reactions (podpowiedź nie byłaby widoczna)');
      }
      break;
    }
    case 'SCENE_HOTSPOTS': {
      // Id i required liczone na SPŁASZCZONEJ liście (ta sama funkcja co apps/api - flattenHotspots wyżej w tym pliku).
      const outerIds = block.hotspots.map((h) => h.id);
      checkUnique('hotspots', flattenHotspots(block.hotspots).map((h) => h.id));
      checkSubset('requiredHotspots', block.requiredHotspots, outerIds); // lista jest PRZESTARZAŁA i starsza niż zagnieżdżanie: tylko zewnętrzne.
      // Ekran monitora sceny zagnieżdżonej (D-116) w granicach grafiki pulpitu.
      block.hotspots.forEach((h, i) => {
        const screen = h.media?.kind === 'scene' ? h.media.scene.screen : undefined;
        if (screen && (screen.x + screen.w > 100 || screen.y + screen.h > 100)) errors.push(`hotspots[${i}].media.scene.screen: prostokąt wychodzi poza grafikę`);
      });
      // Wariant pionowy sceny (D-116): grafika i prostokąty razem, dokładnie te same przedmioty co scena pozioma (inaczej w pionie
      // zniknąłby przedmiot albo drzwi), prostokąty w granicach grafiki.
      if ((block.imagePortrait === undefined) !== (block.portraitHotspots === undefined)) {
        errors.push('imagePortrait i portraitHotspots występują razem (wariant pionowy sceny)');
      }
      if (block.portraitHotspots) {
        const portraitIds = block.portraitHotspots.map((h) => h.id);
        checkUnique('portraitHotspots', portraitIds);
        for (const id of outerIds.filter((id) => !portraitIds.includes(id))) errors.push(`portraitHotspots: brak przedmiotu "${id}" (te same id co hotspots)`);
        for (const id of portraitIds.filter((id) => !outerIds.includes(id))) errors.push(`portraitHotspots: nieznany przedmiot "${id}"`);
        block.portraitHotspots.forEach((h, i) => {
          if (h.x + h.width > 100 || h.y + h.height > 100) errors.push(`portraitHotspots[${i}] (${h.id}): prostokąt wychodzi poza grafikę`);
        });
      }
      // Okienka easter egga (D-100) nigdy nie są wymagane - także przez przestarzałą listę; wyróżnienia unikalne w bloku (etykieta po id).
      const popupsHotspots = flattenHotspots(block.hotspots).filter((h) => h.media?.kind === 'popups');
      for (const h of popupsHotspots) {
        if (block.requiredHotspots?.includes(h.id)) errors.push(`requiredHotspots: "${h.id}" to okienka (media.kind "popups") - nie mogą być wymagane`);
      }
      checkUnique(
        'media.badge.id',
        popupsHotspots.flatMap((h) => {
          const badge = (h.media as { badge?: { id: string } }).badge;
          return badge ? [badge.id] : [];
        }),
      );
      // Karty obracane (D-209): 2-6 kart, każda z ilustracją przodu i tekstem odwrocia; bez drzwi, mediów, ✓ i easter eggów (tylko obrót).
      // `cardImage` wyłącznie w tym trybie - w scenie byłby martwym polem.
      if (block.presentation === 'flipCards') {
        if (block.hotspots.length < 2 || block.hotspots.length > 6) errors.push(`presentation: flipCards wymaga 2-6 kart (jest ${block.hotspots.length})`);
        block.hotspots.forEach((h, i) => {
          if (h.cardImage === undefined) errors.push(`hotspots[${i}] (${h.id}): flipCards wymaga cardImage`);
          if (h.content === undefined) errors.push(`hotspots[${i}] (${h.id}): flipCards wymaga content (odwrocie karty)`);
          if (h.action !== undefined || h.media !== undefined || h.done !== undefined) {
            errors.push(`hotspots[${i}] (${h.id}): flipCards nie łączy się z action, media ani done`);
          }
        });
      } else {
        block.hotspots.forEach((h, i) => {
          if (h.cardImage !== undefined) errors.push(`hotspots[${i}] (${h.id}): cardImage tylko z presentation: flipCards`);
        });
      }
      block.hotspots.forEach((h, i) => {
        if (h.x + h.width > 100 || h.y + h.height > 100) errors.push(`hotspots[${i}]: obszar wychodzi poza obraz`);
        if (h.done === true) {
          // D-178: miejsce obejrzane w poprzednim przejściu sceny - tylko znak ✓, nieklikalne. Klikalne pola byłyby martwą konfiguracją,
          // a required - ślepym zaułkiem (nie da się go odwiedzić).
          if (
            h.action !== undefined ||
            h.media !== undefined ||
            h.evidence !== undefined ||
            h.note !== undefined ||
            h.required !== undefined ||
            h.content !== undefined ||
            h.narration !== undefined
          ) {
            errors.push(`hotspots[${i}]: done (obejrzane wcześniej) nie może mieć action, media, evidence, note, required, content ani narration`);
          }
        } else if (h.action === 'next') {
          // "Drzwi": klik kończy blok jak przycisk "Dalej" - nigdy nie otwiera karty, więc content/media/evidence/note
          // byłyby martwą konfiguracją (autor mógłby pomyśleć, że działają). `required` też zakazane: drzwi nigdy nie
          // trafiają do `visited` (klik od razu wysyła submit, nie "odwiedza" siebie samych) - required:true na nich
          // byłoby ślepym zaułkiem (blok nigdy nie mógłby się ukończyć: warunek gotowości nigdy nie zostałby spełniony).
          if (h.content !== undefined || h.media !== undefined || h.evidence !== undefined || h.note !== undefined || h.required !== undefined) {
            errors.push(`hotspots[${i}]: action "next" (drzwi) nie może mieć content, media, evidence, note ani required`);
          }
        } else {
          // Zbliżenie przedmiotu (D-086) pokazuje grafikę, nie tekst karty - content jest wymagane tylko przy przedmiocie bez mediów.
          if (h.content === undefined && h.media === undefined) errors.push(`hotspots[${i}]: content albo media jest wymagane (chyba że action: "next")`);
          // Przedmiot ze sceną zagnieżdżoną nie ma "Zabierz" (zbliżenie przechodzi w scenę) - dowód byłby niemożliwy do zebrania.
          if (h.media?.kind === 'scene' && (h.evidence !== undefined || h.note !== undefined)) {
            errors.push(`hotspots[${i}]: przedmiot ze sceną zagnieżdżoną (media.kind "scene") nie może mieć evidence ani note - dowody są w jego scenie`);
          }
          errors.push(...evidenceErrors(`hotspots[${i}]`, h, kindRequired));
        }
        errors.push(...audioMediaErrors(`hotspots[${i}]`, h.media));
        errors.push(...popupsHotspotErrors(`hotspots[${i}]`, h));
        if (h.media?.kind === 'scene') {
          h.media.scene.hotspots.forEach((ih, j) => {
            const label = `hotspots[${i}].media.scene.hotspots[${j}]`;
            if (ih.x + ih.width > 100 || ih.y + ih.height > 100) errors.push(`${label}: obszar wychodzi poza obraz`);
            errors.push(...evidenceErrors(label, ih, kindRequired));
            errors.push(...audioMediaErrors(label, ih.media));
            errors.push(...popupsHotspotErrors(label, ih));
          });
        }
      });
      // D-178: scena z miejscami obejrzanymi wcześniej (`done`) nie może liczyć na domyślne „wszystkie wymagane” (objęłoby nieklikalne ✓) -
      // pozostałe przedmioty (poza drzwiami) mają jawne `required`, a serwer i odtwarzacz biorą wtedy tylko required: true.
      if (block.hotspots.some((h) => h.done === true)) {
        // Scena z samych miejsc obejrzanych wcześniej zaliczałaby się bez żadnej czynności gracza (pomyłka autora).
        if (block.hotspots.every((h) => h.done === true)) errors.push('hotspots: scena musi mieć co najmniej jeden przedmiot, który nie jest „done”');
        // Przestarzała lista wymaganych z id miejsca „done” - ślepy zaułek (nieklikalnego miejsca nie da się obejrzeć).
        const doneSet = new Set(block.hotspots.filter((h) => h.done === true).map((h) => h.id));
        for (const id of block.requiredHotspots ?? []) if (doneSet.has(id)) errors.push(`requiredHotspots: „${id}” jest „done” (nieklikalne)`);
        block.hotspots.forEach((h, i) => {
          if (h.done !== true && h.action !== 'next' && h.required === undefined) {
            errors.push(`hotspots[${i}]: scena z miejscami „done” wymaga jawnego required przy każdym innym przedmiocie`);
          }
        });
      }
      // Drzwi (action:'next') WYKLUCZONE z puli required: nigdy nie trafiają do `visited` same z siebie (klik od razu
      // kończy blok, nie "odwiedza" siebie), więc licząc je "wszystkie required" (fallback, brak jawnych flag) scena
      // z SAMYMI drzwiami (bez innych hotspotów - np. "korytarz") nigdy nie mogłaby się ukończyć.
      const doorIds = new Set(block.hotspots.filter((h) => h.action === 'next').map((h) => h.id));
      // Scena z drzwiami może mieć ZERO wymaganych przedmiotów (D-086: korytarz - tablica jest dowodem opcjonalnym, wyjściem są drzwi),
      // ale tylko gdy KAŻDY przedmiot ma jawnie required: false (świadoma decyzja autora). Częściowe `false` przy reszcie nieustawionej
      // to dalej błąd (pomyłka), a bez drzwi co najmniej jeden przedmiot musi być wymagany.
      // Okienka easter egga (D-100) nigdy nie są wymagane (także w domyślnym „wszystkie”) - poza pulą jak drzwi (apps/api evaluate.ts).
      // Miejsca obejrzane wcześniej (`done`, D-178) też poza pulą - nieklikalne, nie mają (i nie mogą mieć) required.
      const doneIds = new Set(block.hotspots.filter((h) => h.done === true).map((h) => h.id));
      const items = flattenHotspots(block.hotspots).filter((h) => !doorIds.has(h.id) && !doneIds.has(h.id) && h.media?.kind !== 'popups');
      const optionalByDesign = doorIds.size > 0 && items.length > 0 && items.every((h) => h.required === false);
      if (!optionalByDesign) checkRequiredFlags('hotspots', items, errors);
      break;
    }
    case 'DIALOGUE': {
      const ids = block.questions.map((q) => q.id);
      checkUnique('questions', ids);
      checkSubset('requiredQuestions', block.requiredQuestions, ids);
      block.questions.forEach((q, i) => {
        if ((q.answer === undefined) === (q.lines === undefined)) {
          errors.push(`questions[${i}]: dokładnie jedno z pól answer / lines`);
        }
        errors.push(...evidenceErrors(`questions[${i}]`, q, kindRequired));
      });
      checkRequiredFlags('questions', block.questions, errors);
      if (block.phone) errors.push(...phoneErrors(block.phone));
      break;
    }
    case 'EMAIL_ANALYSIS': {
      checkUnique('criteria', block.criteria.map((c) => c.id));
      checkUnique('email.links', block.email.links.map((l) => l.id));
      block.criteria.forEach((c, i) => {
        errors.push(...evidenceErrors(`criteria[${i}]`, c, kindRequired));
        if (c.evidence === true && c.correct !== true) errors.push(`criteria[${i}]: dowodem może być tylko kryterium poprawne (correct: true)`);
      });
      errors.push(...emailTargetErrors(block));
      break;
    }
    case 'TEXT_INPUT_GUIDED': {
      if (block.answer.accept.length === 0 && block.answer.regex === undefined) {
        errors.push('answer: wymagane accept albo regex');
      }
      if (block.answer.regex !== undefined) {
        errors.push(...validateRegex(block.answer.regex));
      }
      if (block.hints.length >= block.maxAttempts) {
        errors.push('hints: podpowiedzi przysługują po błędnej próbie, więc musi ich być mniej niż maxAttempts');
      }
      // Zaznaczanie domeny w adresie (D-181): reguła musi dać się zastosować, a pasek adresu jest tylko w oprawie monitora.
      if (block.markUrl !== undefined) {
        if (block.frame !== 'monitor') errors.push('markUrl: tylko z frame: monitor');
        const marks = urlDomainMarks(block.markUrl);
        if (marks === null) {
          errors.push('markUrl: adres, którego reguła „pierwszy pojedynczy /, druga . w lewo” nie rozkłada poprawnie (brak ukośnika lub kropek, port, ?, #, @, domena typu com.pl)');
        } else {
          // Podświetlona domena musi być odpowiedzią, którą przyjmie serwer - inaczej gracz nie ma szans na poprawną odpowiedź.
          const caseSensitive = block.answer.caseSensitive;
          const same = (a: string) => (caseSensitive ? a === marks.domain : a.toLowerCase() === marks.domain.toLowerCase());
          const regexOk = block.answer.regex !== undefined && validateRegex(block.answer.regex).length === 0 && compileAnswerRegex(block.answer.regex, caseSensitive).test(marks.domain);
          if (!block.answer.accept.some(same) && !regexOk) errors.push(`markUrl: zaznaczona domena „${marks.domain}” nie jest poprawną odpowiedzią (answer)`);
        }
      }
      // Monitor bez adresu nie ma czego pokazać w pasku przeglądarki.
      if (block.frame === 'monitor' && block.markUrl === undefined) errors.push('frame: monitor wymaga markUrl');
      // Strona pod paskiem i scena pod oknem (D-184) są częścią oprawy monitora - bez niej nie ma ich gdzie pokazać.
      if (block.page !== undefined && block.frame !== 'monitor') errors.push('page: tylko z frame: monitor');
      if (block.background !== undefined && block.frame !== 'monitor') errors.push('background: tylko z frame: monitor');
      // Ekran na tle (D-186): tylko z tłem i w obrębie grafiki.
      if (block.backgroundScreen !== undefined) {
        const rect = block.backgroundScreen;
        if (block.background === undefined) errors.push('backgroundScreen: wymaga background');
        if (rect.x + rect.width > 100 || rect.y + rect.height > 100 || rect.width <= 0 || rect.height <= 0) {
          errors.push('backgroundScreen: prostokąt ekranu poza grafiką');
        }
      }
      break;
    }
    case 'ORDERING': {
      checkUnique('items', block.items.map((i) => i.id));
      // Tablica z notatkami (D-182): kartka na każdy etap, tło tylko w tym wyglądzie, bez „zdjęć” start/end (inny układ tablicy).
      if (block.look === 'notes') {
        // Układ tablicy (NotesBoard) ma miejsca na 3 kartki z najwyżej 4 krótkimi notatkami - więcej nie zmieści się czytelnie.
        if (block.items.length !== NOTES_BOARD_CARDS) errors.push(`items: tablica z notatkami ma dokładnie ${NOTES_BOARD_CARDS} etapy`);
        if (block.slots?.length !== block.items.length) errors.push('slots: tablica z notatkami wymaga kartki (slots) na każdy element items');
        const noteTexts = (block.slots ?? []).map((slot) => slot.notes);
        if (noteTexts.some((notes) => notes.length > 4)) errors.push('slots: najwyżej 4 notatki na kartce');
        const longNotes = (value: unknown): boolean => (typeof value === 'string' ? [value] : Object.values(value as Record<string, string>)).some((note) => note.length > 120);
        if (noteTexts.some((notes) => notes.some(longNotes))) errors.push('slots: notatka na kartce najwyżej 120 znaków');
        if (block.background === undefined) errors.push('background: tablica z notatkami wymaga grafiki tablicy');
        if (block.start !== undefined || block.end !== undefined) errors.push('start/end: tablica z notatkami nie ma zdjęć początku i końca');
        const texts = (value: unknown): string[] => (typeof value === 'string' ? [value] : Object.values(value as Record<string, string>));
        if (block.items.some((item) => texts(item.text).some((label) => label.length > 40))) {
          errors.push('items: etykiety etapów na tablicy z notatkami najwyżej 40 znaków');
        }
      } else if (block.slots !== undefined || block.background !== undefined || block.backgroundPortrait !== undefined) {
        errors.push('slots/background: tylko z look "notes"');
      }
      if (block.backgroundPortrait !== undefined && block.background === undefined) errors.push('backgroundPortrait: wymaga background');
      break;
    }
    case 'TABS': {
      const ids = block.tabs.map((t) => t.id);
      checkUnique('tabs', ids);
      checkSubset('requiredTabs', block.requiredTabs, ids);
      // Zdjęcie przypięte do kartki (D-191): tylko w teczce, zawsze z opisem dla czytnika ekranu; opis bez zdjęcia nie ma sensu.
      block.tabs.forEach((tab, i) => {
        if (tab.photo !== undefined && block.look !== 'folder') errors.push(`tabs[${i}].photo: zdjęcie tylko z look "folder"`);
        if (tab.photo !== undefined && tab.photoAlt === undefined) errors.push(`tabs[${i}].photoAlt: zdjęcie wymaga opisu`);
        if (tab.photoAlt !== undefined && tab.photo === undefined) errors.push(`tabs[${i}].photoAlt: opis bez zdjęcia (photo)`);
      });
      // Tło pod teczką (D-178) tylko w wyglądzie teczki; wariant pionowy tylko z poziomym (jak odsłuch).
      if ((block.background !== undefined || block.backgroundPortrait !== undefined) && block.look !== 'folder') {
        errors.push('background: tło zakładek tylko z look "folder"');
      }
      if (block.backgroundPortrait !== undefined && block.background === undefined) errors.push('backgroundPortrait: wymaga background');
      break;
    }
    case 'DOSSIER': {
      // Id dokumentów i wierszy unikalne w CAŁYM bloku (jedna przestrzeń kluczy notatek `<blockId>.<id>` i odpowiedzi opened/noted).
      const rows = flattenDossierRows(block.documents);
      checkUnique('documents/rows', [...block.documents.map((d) => d.id), ...rows.map((r) => r.id)]);
      // Teczka jest nieoceniana, a wszystkie jej pola są publiczne (D-083) - waga > 0 dawałaby punkty za samo przejście.
      if (block.weight !== undefined && block.weight > 0) errors.push('weight: blok DOSSIER jest nieoceniany (waga musi być 0)');
      // Odpowiedź `noted` przyjmuje najwyżej MAX_DOSSIER_EVIDENCE id (evaluate.ts) - więcej dowodów = bloku nie da się ukończyć.
      const evidenceCount = rows.filter((r) => r.evidence === true).length;
      if (evidenceCount > MAX_DOSSIER_EVIDENCE) {
        errors.push(`documents: ${evidenceCount} wierszy-dowodów, najwyżej ${MAX_DOSSIER_EVIDENCE} (limit odpowiedzi noted)`);
      }
      errors.push(...dossierDocumentErrors(block.documents, kindRequired));
      // Telefon ze sceny (D-181): rozmowa leży na ekranie telefonu - tylko jedna rozmowa (bez przekładek), wariant pionowy w komplecie.
      if (block.phone) {
        if (block.documents.length !== 1 || block.documents[0].layout !== 'chat') errors.push('phone: wymaga dokładnie jednego dokumentu z layout: chat');
        errors.push(...phoneErrors(block.phone));
      }
      break;
    }
    case 'INTERROGATION': {
      if (block.backgroundPortrait !== undefined && block.background === undefined) errors.push('backgroundPortrait: wariant pionowy wymaga background');
      // Przesłuchanie (D-118): id pytań unikalne; id kwestii, dokumentów i wierszy konsoli - w JEDNEJ przestrzeni (klucze notatek
      // `<blockId>.<id>`, odpowiedzi noted/opened i /challenge).
      checkUnique('questions', block.questions.map((q) => q.id));
      const lines = block.questions.flatMap((q) => q.lines);
      const documents = block.documents ?? [];
      const rows = flattenDossierRows(documents);
      checkUnique('lines/documents/rows', [...lines.map((l) => l.id), ...documents.map((d) => d.id), ...rows.map((r) => r.id)]);
      checkRequiredFlags('questions', block.questions, errors);
      block.questions.forEach((question, q) => {
        question.lines.forEach((line, l) => {
          const label = `questions[${q}].lines[${l}]`;
          // Kwestie mówi postać, nie lektor - nagranie wymaga roli głosu (jak segmenty nagrania).
          if (line.narration && line.narration.voice === undefined) errors.push(`${label}.narration.voice: kwestia postaci wymaga roli głosu`);
          if (line.fragment && line.contradiction) errors.push(`${label}: kwestia jest fragmentem do notatnika ALBO sprzecznością, nie oboma`);
          if (line.fragment) errors.push(...evidenceErrors(`${label}.fragment`, line.fragment, kindRequired));
          const contradiction = line.contradiction;
          if (contradiction) {
            if (!/^[^.]+\.[^.]+$/.test(contradiction.refutedBy)) {
              errors.push(`${label}.contradiction.refutedBy: klucz dowodu w postaci "<idBloku>.<idElementu>"`);
            }
            if (kindRequired && contradiction.note.kind === undefined) errors.push(`${label}.contradiction.note.kind: dowód wymaga rodzaju notatki`);
          }
        });
      });
      // Konsola: otwiera ją dokładnie jedno pytanie (opensDocuments) - i tylko gdy blok ma dokumenty.
      const openers = block.questions.filter((q) => q.opensDocuments === true).length;
      if (documents.length > 0 && openers !== 1) errors.push('documents: konsolę otwiera dokładnie jedno pytanie z opensDocuments: true');
      if (documents.length === 0 && openers > 0) errors.push('questions: opensDocuments bez documents (nie ma czego otworzyć)');
      errors.push(...dossierDocumentErrors(documents, kindRequired));
      // `noted` (fragmenty + wiersze konsoli) ma ten sam limit odpowiedzi co teczka (evaluate.ts).
      const notable = lines.filter((line) => line.fragment).length + rows.filter((row) => row.evidence === true).length;
      if (notable > MAX_DOSSIER_EVIDENCE) errors.push(`${notable} fragmentów i wierszy-dowodów, najwyżej ${MAX_DOSSIER_EVIDENCE} (limit odpowiedzi noted)`);
      // Bez sprzeczności przesłuchanie nie ma wyniku (samo przejście) - waga > 0 dawałaby punkty za przejście, a reakcje na wynik (także przy
      // jawnej wadze 0) nigdy by się nie pokazały.
      const scored = lines.some((line) => line.contradiction) && block.weight !== 0;
      if (!lines.some((line) => line.contradiction) && block.weight !== undefined && block.weight > 0) {
        errors.push('weight: przesłuchanie bez sprzeczności jest nieoceniane (waga musi być 0)');
      }
      if (!scored && block.reactions?.result) errors.push('reactions.result: przesłuchanie bez wyniku (bez sprzeczności albo z wagą 0) nie ma reakcji na wynik');
      // Wymagany wiersz konsoli jest wymagany tylko wtedy, gdy gracz musi otworzyć konsolę - pytanie konsoli też wymagane.
      const opener = block.questions.find((q) => q.opensDocuments === true);
      const requiredQuestions = requiredItemIds(block.questions, undefined);
      if (opener && rows.some((row) => row.required === true) && !requiredQuestions.includes(opener.id)) {
        errors.push(`questions: wymagane wiersze konsoli wymagają wymaganego pytania konsoli ("${opener.id}")`);
      }
      break;
    }
    case 'OSINT_SPOT': {
      if (block.backgroundPortrait !== undefined && block.background === undefined) errors.push('backgroundPortrait: wariant pionowy wymaga background');
      // OSINT (D-120): id obszarów unikalne; przynajmniej jeden użyty (inaczej wynik dzieliłby przez zero); notatka (dowód) tylko przy
      // użytym, wyjaśnienie pułapki tylko przy nieużytym; obszary w granicach grafiki; nagranie głosem postaci; ukryte zakończenia unikalne.
      const ids = block.spots.map((spot) => spot.id);
      checkUnique('spots', ids);
      if (!block.spots.some((spot) => spot.used)) errors.push('spots: co najmniej jeden obszar z used: true (wynik to trafione użyte / wszystkie użyte)');
      block.spots.forEach((spot, i) => {
        const label = `spots[${i}] (${spot.id})`;
        if (spot.note && !spot.used) errors.push(`${label}: note (dowód) tylko przy obszarze użytym przez oszusta`);
        if (spot.trapText !== undefined && spot.used) errors.push(`${label}: trapText tylko przy pułapce (used: false)`);
        if (spot.note && kindRequired && spot.note.kind === undefined) errors.push(`${label}.note.kind: dowód wymaga rodzaju notatki`);
        if (spot.x + spot.w > 100 || spot.y + spot.h > 100) errors.push(`${label}: obszar wychodzi poza grafikę`);
        const media = spot.media;
        if (media) {
          if (media.narration.voice === undefined) errors.push(`${label}.media.narration.voice: nagranie wymaga roli głosu`);
          if (media.image !== undefined && media.alt === undefined) errors.push(`${label}.media.alt: kadr odtwarzacza (image) wymaga opisu alt`);
          if (media.imagePortrait !== undefined && media.image === undefined) errors.push(`${label}.media.imagePortrait: wariant pionowy wymaga image`);
        }
      });
      for (const id of duplicates(block.spots.flatMap((spot) => (spot.media?.secretEnding ? [spot.media.secretEnding.id] : [])))) {
        errors.push(`spots: powtórzone ukryte zakończenie "${id}"`);
      }
      // Wariant pionowy (jak scena, D-116): grafika i obszary razem, te same id, w granicach.
      if ((block.imagePortrait === undefined) !== (block.portraitSpots === undefined)) errors.push('imagePortrait i portraitSpots występują razem (wariant pionowy)');
      if (block.portraitSpots) {
        const portraitIds = block.portraitSpots.map((spot) => spot.id);
        checkUnique('portraitSpots', portraitIds);
        for (const id of ids.filter((id) => !portraitIds.includes(id))) errors.push(`portraitSpots: brak obszaru "${id}" (te same id co spots)`);
        for (const id of portraitIds.filter((id) => !ids.includes(id))) errors.push(`portraitSpots: nieznany obszar "${id}"`);
        block.portraitSpots.forEach((spot, i) => {
          if (spot.x + spot.w > 100 || spot.y + spot.h > 100) errors.push(`portraitSpots[${i}] (${spot.id}): obszar wychodzi poza grafikę`);
        });
      }
      break;
    }
    case 'LIVE_CALL': {
      if (block.backgroundPortrait !== undefined && block.background === undefined) errors.push('backgroundPortrait: wariant pionowy wymaga background');
      // Rozmowa na żywo (D-122): id węzłów i zakończeń rozłączne, id odpowiedzi unikalne w całym bloku (infoChoices i ścieżka odpowiedzi),
      // każda krawędź prowadzi do istniejącego węzła/zakończenia, graf bez cykli, każdy węzeł i zakończenie osiągalne od `start`,
      // co najmniej jedno zakończenie dobre; kwestie dzwoniącego głosem postaci.
      errors.push(...liveCallErrors(block));
      // Ekran połączenia przychodzącego (B-138b): sloty HTML w obrębie grafiki.
      for (const [slot, rect] of Object.entries(block.ringScreen?.slots ?? {})) {
        if (rect.x + rect.w > 100 || rect.y + rect.h > 100) errors.push(`ringScreen.slots.${slot}: slot wychodzi poza grafikę`);
      }
      break;
    }
    case 'SWIPE_SORT': {
      // Segregowanie wiadomości (D-132): id kart unikalne; co najmniej jedna karta z każdym werdyktem (inaczej „wszystko w lewo” wygrywa).
      checkUnique('cards', block.cards.map((card) => card.id));
      for (const verdict of SWIPE_VERDICTS) {
        if (!block.cards.some((card) => card.correct === verdict)) errors.push(`cards: brak karty z werdyktem "${verdict}"`);
      }
      // D-151: wiadomość ma nadawcę; sytuacja to sam tekst. Jeden rodzaj kart w bloku (licznik i komunikaty mówią „wiadomość” albo „sytuacja”).
      block.cards.forEach((card, i) => {
        if (card.channel === 'situation') {
          if (card.from !== undefined || card.time !== undefined || card.attachment !== undefined) {
            errors.push(`cards[${i}] (${card.id}): karta-sytuacja to sam tekst - bez from, time i attachment`);
          }
        } else if (card.from === undefined) {
          errors.push(`cards[${i}] (${card.id}): wiadomość wymaga nadawcy (from)`);
        }
      });
      if (new Set(block.cards.map((card) => card.channel === 'situation')).size > 1) {
        errors.push('cards: jeden rodzaj kart w bloku - same wiadomości (sms/chat) albo same sytuacje');
      }
      if (block.labels && JSON.stringify(block.labels.suspicious) === JSON.stringify(block.labels.ok)) {
        errors.push('labels: etykiety werdyktów muszą się różnić');
      }
      break;
    }
    case 'BRIEFING': {
      // Odprawa nie ma wyniku (zapis bez odpowiedzi, bez punktów) - waga > 0 tylko zaniżyłaby wynik modułu.
      if (block.weight !== undefined && block.weight > 0) errors.push('weight: blok BRIEFING jest nieoceniany (waga musi być 0)');
      block.steps.forEach((step, index) => errors.push(...briefingSceneErrors(`steps[${index}]`, step)));
      // `nextLabel` (D-160) to etykieta paska na OSTATNIM kroku - na wcześniejszym nigdy by się nie pokazała.
      block.steps.forEach((step, index) => {
        if ('nextLabel' in step && step.nextLabel !== undefined && index !== block.steps.length - 1) {
          errors.push(`steps[${index}].nextLabel: tylko na ostatnim kroku odprawy`);
        }
      });
      break;
    }
    case 'CALL_RECORDING': {
      // Nagranie (D-115): jedna przestrzeń id segmentów; flaga najwyżej jedna na segment; dowód tylko na segmencie z flagą (notatka
      // trafia do notatnika po trafieniu TEJ flagi); każdy segment ma rolę głosu (kwestie rozmowy mówią postacie, nie lektor).
      const segmentIds = block.segments.map((s) => s.id);
      checkUnique('segments', segmentIds);
      const flagged = block.flags.map((f) => f.segmentId);
      for (const id of duplicates(flagged)) errors.push(`flags: segment "${id}" ma więcej niż jedną flagę`);
      checkSubset('flags', flagged, segmentIds);
      block.segments.forEach((segment, i) => {
        if (segment.narration.voice === undefined) errors.push(`segments[${i}].narration.voice: kwestia nagrania wymaga roli głosu`);
      });
      const evidence = block.evidence ?? [];
      checkUnique('evidence', evidence.map((e) => e.id));
      evidence.forEach((item, i) => {
        if (!flagged.includes(item.segmentId)) errors.push(`evidence[${i}].segmentId: "${item.segmentId}" nie jest segmentem z flagą`);
        if (kindRequired && item.note.kind === undefined) errors.push(`evidence[${i}].note.kind: dowód wymaga rodzaju notatki`);
      });
      if (block.backgroundPortrait !== undefined && block.background === undefined) errors.push('backgroundPortrait: wariant pionowy wymaga background');
      break;
    }
    case 'ANNOTATED_REPLAY': {
      if (block.source.kind === 'transcript' && block.source.backgroundPortrait !== undefined && block.source.background === undefined) {
        errors.push('source.backgroundPortrait: wariant pionowy wymaga background');
      }
      // Omówienie (D-115): znaczniki 1..N po kolei; kotwica zgodna ze źródłem (segment dla transkrypcji, punkt dla grafiki). Istnienie
      // bloku źródłowego i segmentów - parseModule (relacja między blokami).
      block.markers.forEach((marker, i) => {
        if (marker.n !== i + 1) errors.push(`markers[${i}].n: znaczniki numerowane kolejno od 1 (oczekiwano ${i + 1})`);
        const { segmentId, x, y } = marker.anchor;
        if (block.source.kind === 'transcript' && (segmentId === undefined || x !== undefined || y !== undefined)) {
          errors.push(`markers[${i}].anchor: przy source.kind "transcript" kotwicą jest wyłącznie segmentId`);
        }
        if (block.source.kind === 'image' && (segmentId !== undefined || x === undefined || y === undefined)) {
          errors.push(`markers[${i}].anchor: przy source.kind "image" kotwicą jest punkt { x, y }`);
        }
      });
      if (block.weight !== undefined && block.weight > 0) errors.push('weight: blok ANNOTATED_REPLAY jest nieoceniany (waga musi być 0)');
      break;
    }
    default:
      break;
  }
  return errors;
}

/**
 * Ostrzeżenia (NIE błędy) dla poprawnego modułu: przestarzałe pola, które nadal działają. Import wypisuje je autorowi. PR 4 usuwa
 * requiredHotspots[] / requiredQuestions[] po migracji fixtur.
 */
export function moduleWarnings(stored: ContentModule): string[] {
  const warnings: string[] = [];
  // Częściowe tłumaczenie (schemaVersion 6): moduł ma już jakiś język poza `pl`, ale nie w każdym polu wielojęzycznym - gracz w tym
  // języku zobaczy w tych polach tekst `pl` (fallback). Moduł tylko po polsku nie dostaje ostrzeżeń.
  for (const locale of localesIn(stored)) {
    if (locale === DEFAULT_CONTENT_LOCALE) continue;
    for (const path of missingTranslations(stored, locale)) warnings.push(`brak tłumaczenia ${locale.toUpperCase()}: ${path}`);
  }
  const contentModule = localizeContent(stored, DEFAULT_CONTENT_LOCALE);
  contentModule.blocks.forEach((block, index) => {
    const where = `blocks[${index}] (${block.id})`;
    // D-096: odtwarzacz nie pokazuje postaci (D-093) - mascot i pose są przestarzałe.
    if (block.mascot !== undefined) warnings.push(`${where}: mascot jest przestarzałe, użyj tip (sam tekst podpowiedzi)`);
    if (block.reactions?.complete?.pose !== undefined || block.reactions?.result?.some((entry) => entry.pose !== undefined)) {
      warnings.push(`${where}: reactions[].pose jest przestarzałe i ignorowane - zostaw sam text`);
    }
    if (block.type === 'SCENE_HOTSPOTS' && block.requiredHotspots !== undefined) {
      warnings.push(`${where}: requiredHotspots[] jest przestarzałe, użyj hotspots[].required`);
    }
    if (block.type === 'SCENE_HOTSPOTS') {
      block.hotspots.forEach((h, i) => {
        if (h.media?.kind === 'scene') {
          h.media.scene.hotspots.forEach((ih, j) => {
            if (ih.note && ih.evidence !== true) {
              warnings.push(`${where}: hotspots[${i}].media.scene.hotspots[${j}].note bez evidence: true nigdy nie trafi do notatnika`);
            }
          });
        }
        if (h.note && h.evidence !== true) warnings.push(`${where}: hotspots[${i}].note bez evidence: true nigdy nie trafi do notatnika`);
      });
    }
    if (block.type === 'EMAIL_ANALYSIS') {
      const anchored = block.criteria.filter((c) => c.target);
      // Klikalne fragmenty tylko przy poprawnych kryteriach zdradzają odpowiedź (D-056): kotwice mają mieć też kryteria błędne.
      if (anchored.length > 0 && anchored.every((c) => c.correct === true)) {
        warnings.push(`${where}: wszystkie kryteria z target są poprawne: klikalność fragmentów zdradza odpowiedź (dodaj kotwice kryteriom błędnym)`);
      }
      block.criteria.forEach((c, i) => {
        const quote = c.target?.kind === 'text' ? c.target.quote : undefined;
        if (quote && block.email.body.split(quote).length > 2) {
          warnings.push(`${where}: criteria[${i}].target.quote występuje w treści więcej niż raz (podświetlone zostanie pierwsze wystąpienie)`);
        }
      });
    }
    if (block.type === 'DIALOGUE' && block.requiredQuestions !== undefined) {
      warnings.push(`${where}: requiredQuestions[] jest przestarzałe, użyj questions[].required`);
    }
  });
  return warnings;
}

/**
 * Każda NAGRYWANA narracja w bloku (`narration` na dowolnej głębokości i `answerNarration` pytań rozmowy - jak NARRATION_PATHS potoku
 * scripts/content) i tekst, który przeczyta głos (`spokenText`, a bez niego `text`). Podpowiedzi (`hints[].narration`) są tylko tekstem
 * (pola `secret`, bez nagrań) - pomijane. Wyjątki muszą odpowiadać TEXT_ONLY_NARRATION_PATHS w scripts/content/src/pipeline.ts (nowe pole
 * narracji tylko-tekstowej = dopisać je tutaj i tam).
 */
export function narrationsIn(node: unknown, path = ''): { path: string; spoken: string }[] {
  if (Array.isArray(node)) return node.flatMap((item, index) => narrationsIn(item, `${path}[${index}]`));
  if (!node || typeof node !== 'object') return [];
  const found: { path: string; spoken: string }[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'hints') continue;
    const here = path ? `${path}.${key}` : key;
    if ((key === 'narration' || key === 'answerNarration') && value && typeof value === 'object' && !Array.isArray(value)) {
      const narration = value as { text?: unknown; spokenText?: unknown };
      const spoken = typeof narration.spokenText === 'string' ? narration.spokenText : narration.text;
      if (typeof spoken === 'string') found.push({ path: here, spoken });
    } else {
      found.push(...narrationsIn(value, here));
    }
  }
  return found;
}

function valueAt(input: unknown, path: (string | number)[]): unknown {
  let node = input;
  for (const key of path) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string | number, unknown>)[key];
  }
  return node;
}

/**
 * Błędy zod z pełną ścieżką pola. Pole wielojęzyczne (schemaVersion 6) to unia „wartość jednojęzyczna | { pl, en }” - zod zgłasza ją
 * jednym „invalid_union”; tu rozwijamy ją do gałęzi pasującej do kształtu danych (obiekt z `pl` = gałąź wielojęzyczna, reszta =
 * jednojęzyczna), żeby autor dostał np. `blocks.0.narration.voice: Invalid enum value`, a nie ogólne „Invalid input”.
 */
function formatIssues(issues: import('zod').ZodIssue[], input: unknown): string[] {
  return issues.flatMap((issue) => {
    if (issue.code === 'invalid_union') {
      const data = valueAt(input, issue.path);
      if (typeof data === 'string' || (data && typeof data === 'object' && !Array.isArray(data))) {
        const branch = issue.unionErrors[hasLocaleShape(data) ? issue.unionErrors.length - 1 : 0];
        const first = branch?.issues[0];
        // Obiekt bez `pl` w miejscu tekstu (np. { "en": "x" } albo { "PL": "x" }): zamiast „Expected string, received object” - podpowiedź.
        if (first && first.code === 'invalid_type' && first.expected === 'string' && first.path.length === issue.path.length) {
          return [`${issue.path.join('.')}: pole wielojęzyczne wymaga klucza "pl" ({ "pl": "…", "en"?: "…" }) albo zwykłego tekstu`];
        }
        if (branch) return formatIssues(branch.issues, input);
      }
    }
    return [`${issue.path.join('.') || '(moduł)'}: ${issue.message}`];
  });
}

/**
 * Waliduje moduł (schemat zod + relacje między polami + reguły całego modułu). Zwraca dane PO parsowaniu (z uzupełnionymi
 * wartościami domyślnymi) - właśnie ta postać jest zapisywana jako wersja kursu, więc serwer nie zgaduje domyślnych.
 */
export function parseModule(input: unknown): ContentModule {
  const parsed = moduleSchema.safeParse(input);
  if (!parsed.success) {
    throw new ContentValidationError(formatIssues(parsed.error.issues, input));
  }
  const contentModule = parsed.data;
  const errors = [...v6FeatureErrors(contentModule), ...newModelErrors(contentModule)];

  // Reguły semantyczne sprawdzane na treści rozwiniętej do KAŻDEGO użytego języka (schemaVersion 6): np. cytat kryterium maila musi
  // być w treści maila tego samego języka, a reguła cyfr lektora (D-109) dotyczy spokenText każdego języka. Błąd, który występuje
  // tylko w innym języku niż `pl`, dostaje prefiks `[en]`. Treść jednojęzyczna = jeden przebieg, jak przed v6.
  const polish = localizeContent(contentModule, DEFAULT_CONTENT_LOCALE);
  const base = moduleSemanticErrors(polish);
  errors.push(...base, ...polishDashErrors(polish));
  for (const locale of localesIn(contentModule)) {
    if (locale === DEFAULT_CONTENT_LOCALE) continue;
    for (const error of moduleSemanticErrors(localizeContent(contentModule, locale))) {
      if (!base.includes(error)) errors.push(`[${locale}] ${error}`);
    }
  }

  if (errors.length > 0) throw new ContentValidationError(errors);
  return contentModule;
}

/**
 * Model treści i18n (D-133, i18n-2) - moduł z jawnym `locales` (moduł 3 i kolejne; moduły sprzed D-133 bez pola nie są objęte):
 *  - każdy język z `locales` jest KOMPLETNY: każde pole wielojęzyczne (teksty, grafiki z wpalonym tekstem, opisy `alt`, etykiety hotspotów,
 *    narracje) ma ten język - inaczej gracz w nim zobaczyłby mieszankę z polskim (zamiast tego kurs bez języka gracza idzie w całości po
 *    polsku z plakietką, D-133). Nagrania narracji w każdym języku sprawdza potok TTS (`--check`);
 *  - każda grafika ma opis (`alt`/`imageAlt`) - tekst wpalony w obraz jest dla czytnika ekranu tylko w opisie.
 * Sprawdzane na treści ZAPISANEJ (przed rozwinięciem języka) - po rozwinięciu obiekty `{ pl, en }` znikają.
 */
function newModelErrors(stored: ContentModule): string[] {
  if (stored.locales === undefined) return [];
  const errors: string[] = [];
  const extra = stored.locales.filter((locale) => locale !== DEFAULT_CONTENT_LOCALE);
  for (const locale of extra) {
    for (const path of missingTranslations(stored, locale)) errors.push(`${path}: brak języka "${locale}" (kurs deklaruje locales: [${stored.locales.join(', ')}])`);
  }
  // Zwykły string w polu wielojęzycznym = tylko `pl` - przy drugim języku to też brak tłumaczenia (missingTranslations widzi tylko `{ pl }`).
  if (extra.length > 0) {
    const label = extra.map((locale) => `"${locale}"`).join(', ');
    const { blocks: _blocks, ...moduleShape } = moduleSchema.shape;
    const modulePaths = new Set(localizedFieldPaths(z.object(moduleShape)));
    const { blocks, ...meta } = stored;
    for (const path of singleLanguageFields(meta, modulePaths)) errors.push(`${path}: brak języka ${label} (pole tylko po polsku)`);
    blocks.forEach((block, index) => {
      const schema = BLOCK_SCHEMAS[block.type as keyof typeof BLOCK_SCHEMAS];
      if (!schema) return;
      for (const path of singleLanguageFields(block, new Set(localizedFieldPaths(schema)), `blocks[${index}]`)) {
        errors.push(`${path}: brak języka ${label} (pole tylko po polsku)`);
      }
    });
  }
  const resolved = localizeContent(stored, DEFAULT_CONTENT_LOCALE);
  resolved.blocks.forEach((block, index) => {
    const where = `blocks[${index}] (${block.id})`;
    const needAlt = (label: string, image: unknown, alt: unknown) => {
      if (image !== undefined && (typeof alt !== 'string' || alt.trim() === '')) errors.push(`${where}: ${label}: grafika bez opisu alt (D-133)`);
    };
    if (block.type === 'BRIEFING') {
      block.steps.forEach((step, s) => {
        needAlt(`steps[${s}]`, step.image, step.alt);
        if (step.kind === 'caseFile') needAlt(`steps[${s}].closedImage (closedAlt)`, step.closedImage, step.closedAlt);
      });
    }
    // Ilustracja obok tekstu i pytania (D-200): schemat wymaga `alt`, tu - także niepustego po przycięciu spacji.
    if ((block.type === 'NARRATIVE' || block.type === 'QUIZ') && block.illustration) {
      needAlt('illustration', block.illustration.image, block.illustration.alt);
    }
    if (block.type === 'SUMMARY' && block.closing) {
      needAlt('closing', block.closing.image, block.closing.alt);
      needAlt('closing.stamp (stampAlt)', block.closing.stamp, block.closing.stampAlt);
      needAlt('closing.note (noteAlt)', block.closing.note, block.closing.noteAlt);
    }
    if (block.type === 'SCENE_HOTSPOTS') {
      for (const [h, hotspot] of block.hotspots.entries()) {
        if (hotspot.media?.kind === 'audio') needAlt(`hotspots[${h}].media`, hotspot.media.image, hotspot.media.alt);
        if (hotspot.media?.kind === 'scene') {
          hotspot.media.scene.hotspots.forEach((inner, i) => {
            if (inner.media?.kind === 'audio') needAlt(`hotspots[${h}].media.scene.hotspots[${i}].media`, inner.media.image, inner.media.alt);
          });
        }
      }
    }
  });
  return errors;
}

/** Pola wielojęzyczne (wg ścieżek schematu) zapisane jednojęzycznie - ścieżki danych (`a.b[2].c`). */
function singleLanguageFields(value: unknown, localizedPaths: Set<string>, path = '', schemaPath = ''): string[] {
  if (localizedPaths.has(schemaPath) && schemaPath !== '') return value === undefined || hasLocaleShape(value) ? [] : [path];
  if (Array.isArray(value)) return value.flatMap((item, index) => singleLanguageFields(item, localizedPaths, `${path}[${index}]`, `${schemaPath}[]`));
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, item]) =>
    singleLanguageFields(item, localizedPaths, path ? `${path}.${key}` : key, schemaPath ? `${schemaPath}.${key}` : key),
  );
}

/**
 * Typografia PL (D-154, decyzja właściciela 2026-10-23): w tekście dla gracza myślnik to półpauza ze spacjami („ – ”), nigdy łącznik
 * („ - ”). Sprawdzane na treści rozwiniętej do `pl`, we wszystkich polach tekstowych (także w listach) poza tymi, których gracz nie
 * widzi: `spokenText` (czyta tylko lektor) oraz `regex`/`accept` (klucz odpowiedzi pola tekstowego).
 */
const NOT_SHOWN_TEXT_KEYS = new Set(['spokenText', 'regex', 'accept']);
function polishDashErrors(contentModule: ResolvedModule): string[] {
  const errors: string[] = [];
  const check = (path: string, text: unknown) => {
    if (typeof text === 'string' && text.includes(' - ')) errors.push(`${path}: łącznik ze spacjami („ - ”) w tekście dla gracza - użyj półpauzy („ – ”)`);
  };
  walkFields(contentModule, (path, key, item) => {
    if (NOT_SHOWN_TEXT_KEYS.has(key)) return;
    if (Array.isArray(item)) item.forEach((entry, index) => check(`${path}[${index}]`, entry));
    else check(path, item);
  });
  return errors;
}

/** Wywołuje `visit` dla każdego pola treści (ścieżka, klucz, wartość, klucz rodzica). */
function walkFields(value: unknown, visit: (path: string, key: string, item: unknown, parentKey: string) => void, path = '', parentKey = ''): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => walkFields(item, visit, `${path}[${index}]`, parentKey));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, item] of Object.entries(value)) {
    const here = path ? `${path}.${key}` : key;
    visit(here, key, item, parentKey);
    walkFields(item, visit, here, key);
  }
}

/**
 * Nowości schemaVersion 6 użyte w module o niższej wersji: pola wielojęzyczne, rodzaje notatek call/log/web i role
 * głosu karol/pawel/oszust. Sprawdzane na treści ZAPISANEJ (przed rozwinięciem języka) - po rozwinięciu obiekty `{ pl, en }` znikają.
 */
function v6FeatureErrors(contentModule: ContentModule): string[] {
  if (contentModule.schemaVersion >= 6) return [];
  const errors: string[] = [];
  const localized = localizedPaths(contentModule);
  if (localized.length > 0) {
    const more = localized.length > 1 ? ` (i ${localized.length - 1} innych pól)` : '';
    errors.push(`${localized[0]}: pola wielojęzyczne ({ pl, en }) wymagają schemaVersion 6${more}`);
  }
  walkFields(contentModule, (path, key, item, parentKey) => {
    if (key === 'kind' && parentKey === 'note' && (V6_NOTE_KINDS as readonly unknown[]).includes(item)) {
      errors.push(`${path}: rodzaj notatki "${String(item)}" wymaga schemaVersion 6`);
    }
    if (key === 'voice' && (V6_VOICE_ROLES as readonly unknown[]).includes(item)) errors.push(`${path}: rola głosu "${String(item)}" wymaga schemaVersion 6`);
  });
  return errors;
}

// --- Tryb prosty (D-132, moduł 3 i kolejne): każdą minigrę ma przejść osoba nietechniczna bez instrukcji -------------------------------
//
// Dozwolone bloki: narracja (NARRATIVE, odprawa BRIEFING), DIALOGUE, SCENE_HOTSPOTS, wybór (QUIZ: 2-3 odpowiedzi, jedna poprawna),
// SWIPE_SORT i raport (SUMMARY). Bloki z limitem czasu (LIVE_CALL) i wymagające wprawy (ORDERING, INTERROGATION, CALL_RECORDING,
// OSINT_SPOT) - zakazane, jak każdy typ spoza listy. VIDEO (D-159) - tylko plik z potoku zasobów (`src`), bez zewnętrznego adresu.
export const SIMPLE_MODE_BLOCK_TYPES = ['NARRATIVE', 'BRIEFING', 'DIALOGUE', 'SCENE_HOTSPOTS', 'QUIZ', 'SWIPE_SORT', 'SUMMARY', 'VIDEO'] as const;
export const SIMPLE_PROMPT_MAX = 90;
export const SIMPLE_FEEDBACK_MAX = 140;
/** Wielokrotny wybór (QUIZ `multiple`, D-158): liczba odpowiedzi. Górna granica - lista z polami wyboru mieści się na telefonie. */
export const SIMPLE_MULTI_MIN = 3;
export const SIMPLE_MULTI_MAX = 6;
export const SIMPLE_MAX_HOTSPOTS = 4;
/** Najmniejszy cel dotykowy (WCAG 2.5.5) w skali wyświetlania. */
export const SIMPLE_TOUCH_TARGET_PX = 44;
/**
 * Najmniejsza scena, na której liczymy cel dotykowy: pozioma - scena 16:9 w obszarze bloku telefonu w poziomie (844×390 bez pasków
 * odtwarzacza: ok. 480×270 px); pionowa (`imagePortrait`, D-116) - grafika na szerokość telefonu w pionie (ok. 360 px) w proporcjach 9:16.
 */
export const SIMPLE_SCENE_REF = {
  landscape: { width: 480, height: 270 },
  portrait: { width: 360, height: 640 },
  // Scena zagnieżdżona (zbliżenie z `p-3` i kontenerem 88% - SceneHotspotsBlock): (480 - 24) × 0,88 i (270 - 24) × 0,88 przy 16:9; na
  // telefonie w pionie (scena główna z `portraitHotspots`) zagnieżdżona nie ma wariantu pionowego - ok. 296 px szerokości.
  nested: { width: 401, height: 216 },
  nestedPortrait: { width: 296, height: 166 },
} as const;

/** Jedno zdanie: po kropce, wykrzykniku, pytajniku albo wielokropku nie ma dalszego tekstu (ani nowej linii). */
export function isOneSentence(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && !/[.!?…]\s+\S/.test(trimmed) && !/\n/.test(trimmed);
}

function instructionErrors(label: string, value: string | undefined): string[] {
  if (value === undefined) return [];
  const errors: string[] = [];
  if (value.length > SIMPLE_PROMPT_MAX) errors.push(`${label}: tryb prosty - polecenie najwyżej ${SIMPLE_PROMPT_MAX} znaków (jest ${value.length})`);
  if (!isOneSentence(value)) errors.push(`${label}: tryb prosty - polecenie to jedno zdanie`);
  return errors;
}

function touchTargetErrors(label: string, rect: { width: number; height: number }, ref: { width: number; height: number }): string[] {
  const width = (rect.width / 100) * ref.width;
  const height = (rect.height / 100) * ref.height;
  if (width >= SIMPLE_TOUCH_TARGET_PX && height >= SIMPLE_TOUCH_TARGET_PX) return [];
  return [
    `${label}: tryb prosty - cel dotykowy min. ${SIMPLE_TOUCH_TARGET_PX}×${SIMPLE_TOUCH_TARGET_PX} px na scenie ${ref.width}×${ref.height} px (jest ${Math.floor(width)}×${Math.floor(height)})`,
  ];
}

/** Reguły trybu prostego (błędy, nie ostrzeżenia) - tylko dla modułu z `simpleMode: true`. */
function simpleModeErrors(contentModule: ResolvedModule): string[] {
  if (contentModule.simpleMode !== true) return [];
  const errors: string[] = [];
  if (contentModule.schemaVersion < 6) errors.push('simpleMode: wymaga schemaVersion 6');
  contentModule.blocks.forEach((block, index) => {
    const where = `blocks[${index}] (${block.id})`;
    if (!(SIMPLE_MODE_BLOCK_TYPES as readonly string[]).includes(block.type)) {
      errors.push(`${where}: tryb prosty nie dopuszcza bloku ${block.type} (dozwolone: ${SIMPLE_MODE_BLOCK_TYPES.join(', ')})`);
      return;
    }
    errors.push(...instructionErrors(`${where}: tip`, block.tip));
    // Brak limitów czasu - także w polach, które dopiero powstaną (dziś limit ma wyłącznie LIVE_CALL, zakazany wyżej).
    walkFields(block, (path, key) => {
      if (/timelimit/i.test(key)) errors.push(`${where}: ${path}: tryb prosty nie dopuszcza limitów czasu`);
    });
    switch (block.type) {
      case 'VIDEO': {
        // Zewnętrzny adres to inny host niż CONTENT_BASE_URL (CSP media-src go nie przepuści) i plik bez kontroli treści.
        if (block.src === undefined) errors.push(`${where}: src: tryb prosty - wideo tylko z potoku zasobów (src), nie z adresu url`);
        break;
      }
      case 'QUIZ': {
        errors.push(...instructionErrors(`${where}: prompt`, block.prompt));
        const correctCount = block.options.filter((option) => option.correct === true).length;
        if (block.multiple === true) {
          // Wielokrotny wybór (D-158): 3-6 odpowiedzi, co najmniej jedna poprawna i jedna błędna (inaczej „zaznacz wszystko” zawsze trafia).
          if (block.options.length < SIMPLE_MULTI_MIN || block.options.length > SIMPLE_MULTI_MAX) {
            errors.push(`${where}: options: wielokrotny wybór - ${SIMPLE_MULTI_MIN}-${SIMPLE_MULTI_MAX} odpowiedzi (jest ${block.options.length})`);
          }
          if (correctCount < 1 || correctCount === block.options.length) errors.push(`${where}: options: wielokrotny wybór - co najmniej jedna poprawna i jedna błędna odpowiedź`);
        } else {
          if (block.options.length > 3) errors.push(`${where}: options: tryb prosty - 2-3 odpowiedzi (jest ${block.options.length})`);
          if (correctCount !== 1) errors.push(`${where}: options: tryb prosty - dokładnie jedna poprawna odpowiedź`);
        }
        block.options.forEach((option, i) => {
          if (option.feedback === undefined) errors.push(`${where}: options[${i}].feedback: tryb prosty - każda odpowiedź ma zdanie po kliknięciu`);
          else if (option.feedback.length > SIMPLE_FEEDBACK_MAX) errors.push(`${where}: options[${i}].feedback: tryb prosty - najwyżej ${SIMPLE_FEEDBACK_MAX} znaków`);
        });
        // D-204: jedna próba - podpowiedź w QUIZ dziś nieużywana; pole zostaje wymagane (krok „Powtórz quiz”), komunikat mówi to wprost.
        if (block.hint === undefined) errors.push(`${where}: hint: tryb prosty - podpowiedź jest wymagana (w pytaniu quizu dziś nieużywana, D-204)`);
        break;
      }
      case 'SWIPE_SORT': {
        errors.push(...instructionErrors(`${where}: prompt`, block.prompt));
        if (block.hint === undefined) errors.push(`${where}: hint: tryb prosty - podpowiedź po 2 błędach jest wymagana`);
        break;
      }
      case 'SCENE_HOTSPOTS': {
        const all = flattenHotspots(block.hotspots);
        if (all.length > SIMPLE_MAX_HOTSPOTS) errors.push(`${where}: hotspots: tryb prosty - najwyżej ${SIMPLE_MAX_HOTSPOTS} cele (jest ${all.length})`);
        // Bez `tip` odtwarzacz pokazałby domyślną podpowiedź sceny - dwa zdania (player/hints.tsx DEFAULT_HINT).
        if (block.tip === undefined) errors.push(`${where}: tip: tryb prosty - scena wymaga własnego polecenia (jedno zdanie)`);
        // Karty obracane (D-209, B-187): celem jest cała karta (przycisk na pół obszaru bloku, layout-check q10), a prostokąty x/y/w/h służą
        // tylko starszemu odtwarzaczowi - reguła celu dotykowego sceny ich nie dotyczy.
        if (block.presentation === 'flipCards') break;
        block.hotspots.forEach((h, i) => {
          errors.push(...touchTargetErrors(`${where}: hotspots[${i}] (${h.id})`, h, SIMPLE_SCENE_REF.landscape));
          // Scena zagnieżdżona (np. ekran telefonu) jest mniejsza niż scena główna (zbliżenie z marginesem) - własna scena odniesienia, a przy
          // scenie z wariantem pionowym także pionowa (zagnieżdżona nie ma swojego wariantu pionowego).
          if (h.media?.kind === 'scene') {
            const refs = block.portraitHotspots ? [SIMPLE_SCENE_REF.nested, SIMPLE_SCENE_REF.nestedPortrait] : [SIMPLE_SCENE_REF.nested];
            h.media.scene.hotspots.forEach((inner, j) => {
              for (const ref of refs) errors.push(...touchTargetErrors(`${where}: hotspots[${i}].media.scene.hotspots[${j}] (${inner.id})`, inner, ref));
            });
          }
        });
        (block.portraitHotspots ?? []).forEach((h, i) => errors.push(...touchTargetErrors(`${where}: portraitHotspots[${i}] (${h.id})`, h, SIMPLE_SCENE_REF.portrait)));
        break;
      }
      default:
        break;
    }
  });
  return errors;
}

/** Reguły semantyczne modułu rozwiniętego do jednego języka (bloki, relacje między blokami, reguła cyfr lektora, SUMMARY). */
function moduleSemanticErrors(contentModule: ResolvedModule): string[] {
  const errors: string[] = [];

  const seen = new Set<string>();
  contentModule.blocks.forEach((block, index) => {
    if (seen.has(block.id)) errors.push(`blocks[${index}]: powtórzony identyfikator bloku "${block.id}"`);
    seen.add(block.id);
    for (const error of validateBlockSemantics(block, contentModule.schemaVersion)) errors.push(`blocks[${index}] (${block.id}): ${error}`);
    if (contentModule.schemaVersion < 3) {
      for (const feature of v3FeaturesUsed(block)) {
        errors.push(`blocks[${index}] (${block.id}): pole ${feature} wymaga schemaVersion 3`);
      }
    }
    if (contentModule.schemaVersion < 4) {
      if (block.type === 'NARRATIVE') errors.push(`blocks[${index}] (${block.id}): blok NARRATIVE wymaga schemaVersion 4`);
      for (const feature of v4FeaturesUsed(block)) {
        errors.push(`blocks[${index}] (${block.id}): pole ${feature} wymaga schemaVersion 4`);
      }
    }
    if (contentModule.schemaVersion < 5) {
      if (block.type === 'BRIEFING') errors.push(`blocks[${index}] (${block.id}): blok BRIEFING wymaga schemaVersion 5`);
      if (block.type === 'DOSSIER') errors.push(`blocks[${index}] (${block.id}): blok DOSSIER wymaga schemaVersion 5`);
      for (const feature of v5FeaturesUsed(block)) errors.push(`blocks[${index}] (${block.id}): pole ${feature} wymaga schemaVersion 5`);
    }
    if (
      contentModule.schemaVersion < 6 &&
      (block.type === 'CALL_RECORDING' ||
        block.type === 'ANNOTATED_REPLAY' ||
        block.type === 'INTERROGATION' ||
        block.type === 'OSINT_SPOT' ||
        block.type === 'LIVE_CALL' ||
        block.type === 'SWIPE_SORT')
    ) {
      errors.push(`blocks[${index}] (${block.id}): blok ${block.type} wymaga schemaVersion 6`);
    }
  });

  // Sprzeczność w przesłuchaniu (D-118): `refutedBy` wskazuje dowód (element z evidence i notatką) z WCZEŚNIEJSZEGO bloku - gracz musi
  // go mieć w notatniku, zanim dojdzie do przesłuchania.
  contentModule.blocks.forEach((block, index) => {
    if (block.type !== 'INTERROGATION') return;
    block.questions.forEach((question, q) => {
      question.lines.forEach((line, l) => {
        const refutedBy = line.contradiction?.refutedBy;
        if (refutedBy === undefined || !/^[^.]+\.[^.]+$/.test(refutedBy)) return;
        const [blockId, itemId] = refutedBy.split('.');
        const sourceIndex = contentModule.blocks.findIndex((b) => b.id === blockId);
        const where = `blocks[${index}] (${block.id}): questions[${q}].lines[${l}].contradiction.refutedBy`;
        if (sourceIndex < 0 || sourceIndex >= index) {
          errors.push(`${where}: "${refutedBy}" - blok "${blockId}" musi być WCZEŚNIEJ w module`);
          return;
        }
        const item = noteItemsOf(contentModule.blocks[sourceIndex] as ServerBlock & Record<string, unknown>).find((candidate) => candidate.id === itemId);
        if (!item || item.evidence !== true || !item.note?.text) errors.push(`${where}: "${refutedBy}" nie jest dowodem (evidence z notatką) w bloku "${blockId}"`);
      });
    });
  });

  // Omówienie na transkrypcji (D-115): blok źródłowy to CALL_RECORDING tego modułu, a kotwice wskazują jego segmenty.
  contentModule.blocks.forEach((block, index) => {
    if (block.type !== 'ANNOTATED_REPLAY' || block.source.kind !== 'transcript') return;
    const where = `blocks[${index}] (${block.id})`;
    const fromBlock = block.source.fromBlock;
    const sourceIndex = contentModule.blocks.findIndex((b) => b.id === fromBlock);
    const source = contentModule.blocks[sourceIndex];
    if (!source || source.type !== 'CALL_RECORDING') {
      errors.push(`${where}: source.fromBlock "${fromBlock}" nie jest blokiem CALL_RECORDING tego modułu`);
      return;
    }
    // Znaczniki omówienia wskazują flagi nagrania - omówienie przed nagraniem odsłoniłoby klucz odpowiedzi (API wstrzymuje je tylko
    // do dotarcia gracza do bloku omówienia, D-115).
    if (sourceIndex > index) errors.push(`${where}: omówienie musi stać PO bloku nagrania "${fromBlock}" (znaczniki zdradzają flagi)`);
    for (const id of duplicates(block.markers.flatMap((m) => (m.anchor.segmentId ? [m.anchor.segmentId] : [])))) {
      errors.push(`${where}: więcej niż jeden znacznik przy segmencie "${id}"`);
    }
    const segmentIds = source.segments.map((s) => s.id);
    block.markers.forEach((marker, m) => {
      const segmentId = marker.anchor.segmentId;
      if (segmentId !== undefined && !segmentIds.includes(segmentId)) {
        errors.push(`${where}: markers[${m}].anchor.segmentId "${segmentId}" nie istnieje w bloku "${source.id}"`);
      }
    });
  });

  // Metadane modułu z wersji 4 (nie są ścieżką WEWNĄTRZ bloku, więc osobne sprawdzenie od v3FeaturesUsed/v4FeaturesUsed).
  if (contentModule.schemaVersion < 4) {
    if (contentModule.subtitle !== undefined) errors.push('subtitle: wymaga schemaVersion 4');
    if (contentModule.level !== undefined) errors.push('level: wymaga schemaVersion 4');
    if (contentModule.objectives !== undefined) errors.push('objectives: wymaga schemaVersion 4');
  }
  // Miniatura modułu (D-084) - addytywnie w v5. Istnienie pliku sprawdza potok zasobów (--assets), jak obrazy bloków.
  if (contentModule.schemaVersion < 5 && contentModule.thumbnail !== undefined) errors.push('thumbnail: wymaga schemaVersion 5');
  // Okładki i numer sprawy (szablon modułu, D-163) - addytywnie w v5, jak miniatura; pliki sprawdza potok zasobów.
  if (contentModule.schemaVersion < 5 && contentModule.cover !== undefined) errors.push('cover: wymaga schemaVersion 5');
  if (contentModule.schemaVersion < 5 && contentModule.caseNumber !== undefined) errors.push('caseNumber: wymaga schemaVersion 5');
  // Uwaga na ekranie startu (D-171) - addytywnie w v5, jak okładki.
  if (contentModule.schemaVersion < 5 && contentModule.startNotice !== undefined) errors.push('startNotice: wymaga schemaVersion 5');
  errors.push(...simpleModeErrors(contentModule));
  // Wielokrotny wybór (D-158) istnieje tylko w trybie prostym: ocena idzie przez /check (próby do skutku), a zwykły zapis bloku przyjmuje
  // jeden indeks odpowiedzi.
  if (contentModule.simpleMode !== true) {
    contentModule.blocks.forEach((block, index) => {
      if (block.type === 'QUIZ' && block.multiple === true) errors.push(`blocks[${index}] (${block.id}): multiple: wielokrotny wybór wymaga simpleMode`);
    });
  } else {
    // Pytanie na fałszywej stronie (D-190) ma odtwarzacz tylko poza trybem prostym (tam pytanie jest na wspólnym monitorze, D-164).
    contentModule.blocks.forEach((block, index) => {
      if (block.type === 'QUIZ' && block.frame !== undefined) errors.push(`blocks[${index}] (${block.id}): frame: pytanie na fałszywej stronie tylko poza trybem prostym`);
    });
  }
  // Zadania sprawy (BRIEFING, krok caseFile, D-081): unikalne id, completeWhen wskazuje istniejące bloki modułu, ale nie
  // BRIEFING - "Pomiń odprawę" zalicza blok odprawy, a pominięcie nie może odhaczać zadań. Relacja z INNYMI blokami, więc
  // sprawdzenie na poziomie modułu (validateBlockSemantics widzi tylko jeden blok).
  const blockTypes = new Map(contentModule.blocks.map((b) => [b.id, b.type]));
  contentModule.blocks.forEach((block, index) => {
    if (block.type !== 'BRIEFING') return;
    block.steps.forEach((step, s) => {
      if (step.kind !== 'caseFile' || !step.tasks) return;
      const where = `blocks[${index}] (${block.id}): steps[${s}].tasks`;
      for (const id of duplicates(step.tasks.map((task) => task.id))) errors.push(`${where}: powtórzony identyfikator "${id}"`);
      step.tasks.forEach((task, t) => {
        for (const id of duplicates(task.completeWhen)) errors.push(`${where}[${t}].completeWhen: powtórzony blok "${id}"`);
        for (const id of task.completeWhen) {
          const type = blockTypes.get(id);
          if (type === undefined) errors.push(`${where}[${t}].completeWhen: nieznany blok "${id}"`);
          else if (type === 'BRIEFING') errors.push(`${where}[${t}].completeWhen: blok odprawy (BRIEFING) nie może odhaczać zadań`);
        }
      });
    });
  });

  // Lektor źle czyta cyfry (godziny, kwoty, numery - fix/tts-numbers, D-109): tekst czytany przez głos (`spokenText`, a bez niego
  // `text`) każdej nagrywanej narracji (blok, kroki odprawy, hotspoty, media, sceny zagnieżdżone, odpowiedzi rozmowy) jest bez cyfr -
  // liczby słownie w `spokenText`, w przypadku zależnym od zdania. Napisy (`text`, `cues`) zostają z cyframi.
  contentModule.blocks.forEach((block, index) => {
    for (const { path, spoken } of narrationsIn(block)) {
      if (/\d/.test(spoken)) errors.push(`blocks[${index}] (${block.id}): ${path}: cyfry w tekście czytanym przez lektora - dodaj spokenText ze słownym zapisem`);
    }
  });

  const summaries = contentModule.blocks.map((b, i) => (b.type === 'SUMMARY' ? i : -1)).filter((i) => i >= 0);
  if (summaries.length > 1) errors.push('SUMMARY: co najwyżej jeden blok podsumowania');
  if (summaries.length === 1 && summaries[0] !== contentModule.blocks.length - 1) {
    errors.push('SUMMARY: blok podsumowania musi być ostatni');
  }
  // Ekran zamknięcia sprawy (D-089): sloty w granicach sceny raportu.
  for (const block of contentModule.blocks) {
    if (block.type !== 'SUMMARY' || !block.closing) continue;
    for (const [name, rect] of Object.entries(block.closing.slots)) {
      if (rect.x + rect.w > 100 || rect.y + rect.h > 100) errors.push(`SUMMARY: closing.slots.${name} wychodzi poza scenę raportu`);
    }
    // Wariant pionowy (D-098): komplet slotów wymusza schemat, tu - granice pionowej sceny.
    for (const [name, rect] of Object.entries(block.closing.portrait?.slots ?? {})) {
      if (rect.x + rect.w > 100 || rect.y + rect.h > 100) errors.push(`SUMMARY: closing.portrait.slots.${name} wychodzi poza pionową scenę raportu`);
    }
  }

  return errors;
}
