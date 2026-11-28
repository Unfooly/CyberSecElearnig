import { createHash, randomBytes } from 'node:crypto';
import { basename, join, resolve } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { alignmentToCues, splitSentences } from './cues.js';
import { audioKey, manifestKey, narrationHash, secretAudioKey, sidecarKey } from './hash.js';
import { contentIndex, contentNode, encode, isObject, type Json, readJsonFile, say, writeIfChanged } from './io.js';
import { confirm, enforceMaxChars, formatPlan, summarizePlan, type PlannedNarration } from './plan.js';
import { AUDIO_CONTENT_TYPE, IMMUTABLE_CACHE, JSON_CONTENT_TYPE, MUTABLE_CACHE } from './stores/key.js';
import type { ObjectStore, TtsProvider } from './types.js';
import { isPlaceholderVoiceId, voiceRoleOf, type Voices } from './voices.js';

// Potok audio narracji dla jednego modułu (packages/content/modules/<slug>/module.json): zbiera narracje, dla każdej liczy skrót wejścia
// (tekst, model, język, głos), sprawdza magazyn (HEAD) i generuje TYLKO to, czego brakuje. Wyniki (audioUrl, durationMs, cues) wpisuje do
// module.json, a `audio.lock.json` (w repo) zapamiętuje skróty, głos i wersję partii: dzięki niemu `--check` działa OFFLINE (bez kluczy i sieci)
// i wykrywa narrację, której tekst zmieniono bez ponownego generowania. Nagrania i sidecary (czasy napisów) są niemutowalne (nazwa z hashem).
// Kolejność kontraktu: walidacja modułu -> plan -> limit znaków -> potwierdzenie -> DOPIERO WTEDY pierwsze wywołanie ElevenLabs.
// Zasoby modułów (obrazy, avatary): assets.ts (osobny potok, --assets); oba dzielą io.ts (odczyt/zapis JSON, packages/content/dist).

/**
 * Miejsca narracji, dla których GENERUJEMY audio (wzorce ścieżek; `*` = każdy element tablicy). Pliki audio, sidecary (pełny tekst napisów)
 * i manifest lądują w PUBLICZNYM magazynie bez autoryzacji, więc wolno tu umieszczać wyłącznie pola sklasyfikowane jako `client`
 * (FIELD_CLASSIFICATION w packages/content). Pola `secret` (podpowiedzi) zostają tekstowe: assertNarrationPathsClassified pilnuje tego
 * przy każdym uruchomieniu i w teście. Audio podpowiedzi przez API po odblokowaniu (podpisany URL): backlog B-082.
 */
export const NARRATION_PATHS: string[][] = [
  ['narration'],
  ['hotspots', '*', 'narration'],
  // Hotspot WEWNĄTRZ zagnieżdżonej sceny (hotspots[].media.kind: 'scene', B-086/D-071) - dla hotspotów, których media NIE
  // jest 'scene', `expand()` po prostu nie trafi na klucz `scene` pod `media` i zwróci [] (bez błędu).
  ['hotspots', '*', 'media', 'scene', 'hotspots', '*', 'narration'],
  ['questions', '*', 'answerNarration'],
  ['questions', '*', 'lines', '*', 'narration'],
  // BRIEFING (schemaVersion 5): narracja per krok odprawy.
  ['steps', '*', 'narration'],
  // Media audio hotspotu nagrywane potokiem zamiast gotowego pliku (schemaVersion 5, D-082), np. poczta głosowa głosem "bank".
  ['hotspots', '*', 'media', 'narration'],
  ['hotspots', '*', 'media', 'scene', 'hotspots', '*', 'media', 'narration'],
  // Nagranie rozmowy (CALL_RECORDING, D-115): każdy segment osobnym nagraniem głosem postaci (`narration.voice`); długości nagrań
  // (durationMs) wyznaczają oś czasu odsłuchu i okna flag. Znaczniki omówienia (ANNOTATED_REPLAY) - narracja lektora per znacznik.
  ['segments', '*', 'narration'],
  ['markers', '*', 'narration'],
  // OSINT (D-120): nagranie przy obszarze strony (webinar) głosem postaci.
  ['spots', '*', 'media', 'narration'],
  // Rozmowa na żywo (D-122): kwestie dzwoniącego (głos postaci) i zakończenia (zwykle lektor).
  ['nodes', '*', 'narration'],
  ['endings', '*', 'narration'],
];

/** Narracje w polach `secret`: bez audio (tylko tekst). Wpisane audioUrl/durationMs/cues w takim polu to błąd modułu. */
export const TEXT_ONLY_NARRATION_PATHS: string[][] = [['hints', '*', 'narration']];

const NARRATION_LEAVES = ['text', 'audioUrl', 'durationMs', 'cues[].text', 'cues[].startMs'];
const toClassificationPath = (path: string[]) => path.map((part) => (part === '*' ? '[]' : `.${part}`)).join('').replace(/^\./, '');

/**
 * Wiąże NARRATION_PATHS z klasyfikacją pól: każda ścieżka audio musi w KAŻDYM typie bloku, który ją ma, mieć wszystkie pola narracji jako
 * `client` (i żadnego jako `secret`), a każde pole narracji sklasyfikowane jako `secret` musi być na liście TEXT_ONLY (żadne nie może
 * wisieć poza obiema listami). Rzuca przy niezgodności (nowe pole narracji w schemacie bez decyzji tutaj = błąd, nie ciche audio).
 */
export function assertNarrationPathsClassified(
  classification: Record<string, { client: string[]; secret: string[] }> = contentIndex.FIELD_CLASSIFICATION,
): void {
  const audioPrefixes = NARRATION_PATHS.map(toClassificationPath);
  const textOnlyPrefixes = TEXT_ONLY_NARRATION_PATHS.map(toClassificationPath);
  for (const prefix of audioPrefixes) {
    const owners = Object.entries(classification).filter(([, fields]) => [...fields.client, ...fields.secret].includes(`${prefix}.text`));
    if (owners.length === 0) throw new Error(`NARRATION_PATHS: ścieżka "${prefix}" nie istnieje w klasyfikacji pól (schemat się zmienił?).`);
    for (const [type, fields] of owners) {
      for (const leaf of NARRATION_LEAVES) {
        const path = `${prefix}.${leaf}`;
        if (fields.secret.includes(path) || !fields.client.includes(path)) {
          throw new Error(`NARRATION_PATHS: pole "${path}" (${type}) nie jest polem client: audio publicznego magazynu nie może go zawierać.`);
        }
      }
    }
  }
  for (const [type, fields] of Object.entries(classification)) {
    for (const path of [...fields.client, ...fields.secret]) {
      if (!/[nN]arration\.audioUrl$/.test(path)) continue;
      const prefix = path.slice(0, -'.audioUrl'.length);
      if (fields.secret.includes(path)) {
        if (!textOnlyPrefixes.includes(prefix)) throw new Error(`Pole narracji "${prefix}" (${type}) jest secret, ale nie ma go w TEXT_ONLY_NARRATION_PATHS.`);
      } else if (!audioPrefixes.includes(prefix)) {
        throw new Error(`Pole narracji "${prefix}" (${type}) jest client, ale nie ma go w NARRATION_PATHS (audio nie zostałoby wygenerowane).`);
      }
    }
  }
  // Odwrotnie dla nagrań pól tajnych (B-135): każde pole MUSI być secret - inaczej losowa nazwa trafiłaby do klienta przed trafieniem.
  for (const prefix of SECRET_AUDIO_PATHS.map(toClassificationPath)) {
    const owners = Object.entries(classification).filter(([, fields]) => [...fields.client, ...fields.secret].includes(`${prefix}.text`));
    if (owners.length === 0) throw new Error(`SECRET_AUDIO_PATHS: ścieżka "${prefix}" nie istnieje w klasyfikacji pól (schemat się zmienił?).`);
    for (const [type, fields] of owners) {
      for (const leaf of SECRET_AUDIO_LEAVES) {
        const path = `${prefix}.${leaf}`;
        if (fields.client.includes(path) || !fields.secret.includes(path)) {
          throw new Error(`SECRET_AUDIO_PATHS: pole "${path}" (${type}) nie jest polem secret: adres nagrania nie może trafić do klienta przed trafieniem.`);
        }
      }
    }
  }
}

export interface NarrationRef {
  /** Klucz w lockfile: `<blockId>#<ścieżka>` (np. `rozmowa#questions.0.lines.1.narration`). */
  id: string;
  blockId: string;
  holder: Record<string, unknown>;
  key: string;
  /** Tekst WYŚWIETLANY (narration.text) - zawsze; napisy/cues, gdy są generowane, pochodzą wyłącznie z niego. */
  text: string;
  /** Tekst do PRZECZYTANIA, gdy różni się od wyświetlanego (godziny, kwoty, domeny, hasła) - patrz ttsInputOf. */
  spokenText?: string;
  /** Rola głosu (narration.voice, brak = narrator) - voiceId z voices.json (D-082). */
  voice: string;
  /** Język nagrania (B-146): `pl` (klucz locka bez sufiksu) albo inny język treści (klucz `<blockId>#<ścieżka>@<język>`). */
  locale: string;
  /**
   * Nagranie pola secret (przyznanie po podważeniu, B-135): losowa nazwa pliku (secretAudioKey, zapamiętana w locku), bez sidecara
   * z napisami, poza publicznym manifestem, w module tylko audioUrl/durationMs (bez cues).
   */
  secret?: boolean;
}

/**
 * Pola secret z nagraniem (B-135, D-150): przyznanie po trafionym podważeniu (`contradiction.challengeLine`) głosem postaci kwestii
 * (`narration.voice` tej kwestii). Adres zna tylko serwer (pole secret w module.json) i wysyła go dopiero po trafieniu.
 */
export const SECRET_AUDIO_PATHS: string[][] = [['questions', '*', 'lines', '*', 'contradiction', 'challengeLine']];
const SECRET_AUDIO_LEAVES = ['text', 'spokenText', 'audioUrl', 'durationMs'];

/** To, co faktycznie idzie do ElevenLabs i do hasha/lockfile: spokenText, gdy jest, inaczej tekst wyświetlany. */
export function ttsInputOf(ref: Pick<NarrationRef, 'text' | 'spokenText'>): string {
  return ref.spokenText ?? ref.text;
}

function expand(node: unknown, path: string[], trail: string[]): { holder: Json; key: string; trail: string[] }[] {
  const [head, ...rest] = path;
  if (rest.length === 0) return isObject(node) && isObject(node[head]) ? [{ holder: node, key: head, trail: [...trail, head] }] : [];
  if (head === '*') {
    return Array.isArray(node) ? node.flatMap((item, index) => expand(item, rest, [...trail, String(index)])) : [];
  }
  return isObject(node) ? expand(node[head], rest, [...trail, head]) : [];
}

const DEFAULT_LOCALE = 'pl';

/** Klucz locka nagrania: `pl` bez sufiksu (jak przed schemaVersion 6), inne języki z sufiksem `@<język>` (jak klucze locka zasobów). */
const lockId = (base: string, locale: string) => (locale === DEFAULT_LOCALE ? base : `${base}@${locale}`);

/**
 * Nagrania narracji per język (schemaVersion 6, D-114; B-146): narracja jednojęzyczna - ona sama (`pl`); wielojęzyczna
 * `{ voice?, pl: {...}, en?: {...} }` - obiekt każdego języka osobno (tam potok wpisuje audioUrl/durationMs/cues), rola głosu wspólna.
 * Kolejność języków jak w CONTENT_LOCALES (pl pierwszy), żeby plan i lock były deterministyczne.
 */
function narrationBodies(narration: Json): { locale: string; body: Json; voice: string }[] {
  const voice = voiceRoleOf(narration);
  if (!contentIndex.isLocalizedValue(narration)) return [{ locale: DEFAULT_LOCALE, body: narration, voice }];
  return contentIndex.CONTENT_LOCALES.filter((locale) => locale === DEFAULT_LOCALE || narration[locale] !== undefined).map((locale) => ({
    locale,
    body: isObject(narration[locale]) ? (narration[locale] as Json) : {},
    voice,
  }));
}

/** Zbiera narracje modułu i dodatkowo pilnuje kompletności: każdy obiekt pod kluczem narration/answerNarration musi być objęty wzorcami. */
export function collectNarrations(raw: Json): NarrationRef[] {
  const blocks = Array.isArray(raw.blocks) ? raw.blocks : [];
  const refs: NarrationRef[] = [];
  const seen = new Set<unknown>();
  for (const block of blocks) {
    if (!isObject(block) || typeof block.id !== 'string') continue;
    for (const path of NARRATION_PATHS) {
      for (const { holder, key, trail } of expand(block, path, [])) {
        const narration = holder[key] as Json;
        seen.add(narration);
        for (const { locale, body, voice } of narrationBodies(narration)) {
          if (typeof body.text !== 'string' || body.text.trim() === '') continue;
          refs.push({
            id: lockId(`${block.id}#${trail.join('.')}`, locale),
            blockId: block.id,
            holder: body,
            key: '',
            text: body.text,
            spokenText: typeof body.spokenText === 'string' ? body.spokenText : undefined,
            voice,
            locale,
          });
        }
      }
    }
    // Pola secret (podpowiedzi): tylko tekst; audio w takim polu to błąd (trafiłoby do publicznego magazynu razem z napisami).
    for (const path of TEXT_ONLY_NARRATION_PATHS) {
      for (const { holder, key, trail } of expand(block, path, [])) {
        const narration = holder[key] as Json;
        seen.add(narration);
        if ('audioUrl' in narration || 'durationMs' in narration || 'cues' in narration) {
          throw new Error(`Blok "${block.id}": pole ${trail.join('.')} jest tajne (podpowiedź) i nie może mieć audio; usuń audioUrl, durationMs i cues.`);
        }
      }
    }
    // Nagrania pól tajnych (B-135): głos z narracji kwestii, do której należy przyznanie (ścieżka ...lines.<i>.contradiction.challengeLine).
    for (const path of SECRET_AUDIO_PATHS) {
      for (const { holder, key, trail } of expand(block, path, [])) {
        const secretLine = holder[key] as Json;
        // Kwestia, do której należy przyznanie: ta sama ścieżka bez `contradiction.challengeLine`.
        const lineObject = trail.slice(0, -2).reduce<unknown>((node, part) => (isObject(node) || Array.isArray(node) ? (node as Record<string, unknown>)[part] : undefined), block);
        const lineNarration = isObject(lineObject) ? lineObject.narration : undefined;
        // Tekst wielojęzyczny: nagranie tylko `pl`; inny język - czytelny błąd (audioUrl przyznania jest jeden dla wszystkich języków,
        // więc przyznanie EN zagrałoby po polsku). Nagrania przyznań EN wymagają zmiany schematu (B-146, poza zakresem).
        if (contentIndex.isLocalizedValue(secretLine.text)) {
          const other = Object.keys(secretLine.text as Json).filter((locale) => locale !== 'pl' && (secretLine.text as Json)[locale] !== undefined);
          if (other.length > 0) throw new Error(`${block.id}#${trail.join('.')}: nagrania przyznania w języku ${other.join(', ')} nie są jeszcze obsługiwane przez potok (faza EN).`);
        }
        const text = contentIndex.isLocalizedValue(secretLine.text) ? (secretLine.text as Json).pl : secretLine.text;
        if (typeof text !== 'string' || text.trim() === '') continue;
        refs.push({
          id: `${block.id}#${trail.join('.')}`,
          blockId: block.id,
          holder: secretLine,
          key: '',
          text,
          spokenText: typeof secretLine.spokenText === 'string' ? secretLine.spokenText : undefined,
          voice: isObject(lineNarration) ? voiceRoleOf(lineNarration as Json) : 'narrator',
          locale: DEFAULT_LOCALE,
          secret: true,
        });
      }
    }
    // Zabezpieczenie na przyszłość: nowe pole narracji w schemacie bez wzorca tutaj nie może zostać po cichu bez audio.
    const stack: unknown[] = [block];
    while (stack.length > 0) {
      const node = stack.pop();
      if (Array.isArray(node)) stack.push(...node);
      else if (isObject(node)) {
        for (const [name, value] of Object.entries(node)) {
          if (/[nN]arration$/.test(name) && isObject(value) && !seen.has(value)) {
            throw new Error(`Blok "${block.id}": narracja w nieznanym miejscu (${name}); dodaj wzorzec do NARRATION_PATHS.`);
          }
          stack.push(value);
        }
      }
    }
  }
  return refs;
}

/** Narracje bez tekstu (np. same spacje), które mają jeszcze audioUrl: nagranie jest osierocone (nikt go nie odtworzy ani nie zaktualizuje). */
export function findOrphanAudio(raw: Json): string[] {
  const orphans: string[] = [];
  const blocks = Array.isArray(raw.blocks) ? raw.blocks : [];
  for (const block of blocks) {
    if (!isObject(block) || typeof block.id !== 'string') continue;
    for (const path of NARRATION_PATHS) {
      for (const { holder, key, trail } of expand(block, path, [])) {
        for (const { locale, body } of narrationBodies(holder[key] as Json)) {
          const empty = typeof body.text !== 'string' || body.text.trim() === '';
          if (empty && ('audioUrl' in body || 'cues' in body)) orphans.push(lockId(`${block.id}#${trail.join('.')}`, locale));
        }
      }
    }
  }
  return orphans;
}

export interface PipelineParams {
  moduleDir: string;
  version: string;
  model: string;
  language: string;
  /** Rola głosu -> voiceId (scripts/content/voices.json, D-082). Placeholder zamiast ID: generowanie tą rolą odrzucone. */
  voices: Voices;
  /** Głosy ról dla innych języków niż `pl` (B-146, voicesForLocale: brak głosu języka = głos `pl`). Brak języka tutaj = `voices`. */
  localeVoices?: Record<string, Voices>;
  store: ObjectStore;
  /** Brak w trybach --dry-run i --check (bez kluczy i sieci). */
  tts?: TtsProvider;
  maxChars: number;
  yes: boolean;
  dryRun: boolean;
  check: boolean;
  only?: string[];
  input?: Readable;
  output: Writable;
}

interface LockEntry {
  hash: string;
  key: string;
  textSha: string;
  durationMs: number;
  /** lockVersion 2 (D-082): rola i voiceId, którym nagrano TEN wpis. W lockVersion 1 brak - wtedy narrator i Lock.voiceId. */
  voice?: string;
  voiceId?: string;
  /** Nagranie pola tajnego (B-135): `key` losowy (nie skrót), `hash` - skrót wejścia TTS; bez sidecara i poza manifestem. */
  secret?: true;
  /** Język syntezy wpisu innego niż `pl` (B-146, klucz `...@<język>`); brak = Lock.language (nagrania `pl`). */
  language?: string;
}

interface Lock {
  lockVersion: 1 | 2;
  slug: string;
  audioVersion: string;
  model: string;
  language: string;
  /** Tylko lockVersion 1: jeden głos całej partii (dziś głos per wpis). */
  voiceId?: string;
  entries: Record<string, LockEntry>;
}

/** Głos, którym nagrano wpis locka (lockVersion 1: jeden głos partii, narrator). */
const entryVoiceId = (entry: LockEntry, lock: Lock) => entry.voiceId ?? lock.voiceId ?? '';

interface Sidecar {
  hash: string;
  model: string;
  language: string;
  voiceId: string;
  bytes: number;
  durationMs: number;
  cues: { text: string; startMs: number }[];
}

export interface PipelineResult {
  generated: number;
  cached: number;
  chars: number;
  /** Tylko --check: problemy (pusta lista = OK). */
  problems: string[];
  /** Ostrzeżenia niebędące błędem (kod wyjścia bez zmian), np. osierocone audio. */
  warnings: string[];
}

const hashFromKey = (key: string) => key.split('/').pop()!.replace(/\.mp3$/, '');

/**
 * Sidecar z magazynu to dane z zewnątrz (napisy trafiają potem do module.json i do klienta): zły JSON, kształt albo napisy niezgodne z
 * tekstem narracji to "brak" (nagranie zostanie wygenerowane od nowa), nie wpis do modułu. Nazwa pliku ma skrót TEKSTU, ale to nie chroni
 * zawartości sidecara, więc TEKST napisów wyliczamy lokalnie (splitSentences, ta sama funkcja co w alignmentToCues) i wymagamy dokładnej
 * równości z sidecarem: z niezaufanego pliku zostają wyłącznie czasy (startMs), żadna treść, spacja ani granica zdania.
 */
function parseSidecar(bytes: Uint8Array, key: string, voiceId: string, narrationText: string): Sidecar | null {
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes)) as Sidecar;
    if (value.hash !== hashFromKey(key) || value.voiceId !== voiceId || !Number.isInteger(value.durationMs) || value.durationMs > 1_800_000) return null; // 30 min: limit schematu treści (inaczej parseModule przerwałby cały przebieg)
    if (!Array.isArray(value.cues) || value.cues.length === 0) return null;
    const expected = splitSentences(narrationText);
    if (value.cues.length !== expected.length) return null;
    let previous = 0;
    for (const [index, cue] of value.cues.entries()) {
      if (!cue || cue.text !== expected[index] || !Number.isInteger(cue.startMs) || cue.startMs < previous || cue.startMs > value.durationMs) return null;
      previous = cue.startMs;
    }
    if (value.cues[0].startMs !== 0) return null; // napis widoczny od początku nagrania (jak w alignmentToCues)
    return value;
  } catch {
    return null;
  }
}

const textSha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);

/** Głosy ról dla języka nagrania (B-146): `pl` - params.voices; inny język - params.localeVoices[język], a bez wpisu params.voices. */
const voicesOf = (params: Pick<PipelineParams, 'voices' | 'localeVoices'>, locale: string): Voices =>
  (locale === DEFAULT_LOCALE ? undefined : params.localeVoices?.[locale]) ?? params.voices;

/**
 * Język syntezy (wchodzi do skrótu i do żądania ElevenLabs): `pl` - język partii (--language, lock.language), inny język treści - jego
 * kod (ISO 639-1, jak `language_code` ElevenLabs). Zmiana języka partii nie zmienia więc skrótów nagrań EN.
 */
const languageOfLocale = (locale: string, plLanguage: string) => (locale === DEFAULT_LOCALE ? plLanguage : locale);

export async function runPipeline(params: PipelineParams): Promise<PipelineResult> {
  assertNarrationPathsClassified(); // fail-closed: schemat treści a lista pól z audio muszą się zgadzać, zanim cokolwiek trafi do publicznego magazynu
  const modulePath = join(params.moduleDir, 'module.json');
  const lockPath = join(params.moduleDir, 'audio.lock.json');
  const raw = await readJsonFile(modulePath);
  if (!raw) throw new Error(`Brak pliku ${modulePath}.`);
  // 1. Walidacja PRZED czymkolwiek innym: zły moduł nie zużyje budżetu ani nie trafi do magazynu.
  contentNode.parseModule(raw);
  const slug = String(raw.slug);
  // Klucze audio i manifest powstają ze sluga z modułu: musi to być moduł z tego katalogu, inaczej zapis trafiłby do przestrzeni innego modułu.
  if (slug !== basename(resolve(params.moduleDir))) throw new Error(`Slug w module.json ("${slug}") różni się od nazwy katalogu modułu.`);
  const refs = collectNarrations(raw);
  const lock = (await readJsonFile(lockPath)) as Lock | null;
  // Znane formaty: 1 (jeden głos partii) i 2 (głos per wpis, D-082). Nowszego nie zgadujemy - mógłby mieć inną semantykę skrótów.
  if (lock && lock.lockVersion !== 1 && lock.lockVersion !== 2) {
    throw new Error(`audio.lock.json: nieznany lockVersion ${String(lock.lockVersion)} (obsługiwane: 1, 2).`);
  }

  if (params.check) return checkOffline(refs, lock, params, findOrphanAudio(raw));

  // Głos per narracja z roli i języka (voices.json, D-082, B-146) - skrót obejmuje voiceId, więc zmiana głosu roli to nowe nagranie.
  const voiceIdOf = (ref: NarrationRef) => {
    const voiceId = voicesOf(params, ref.locale)[ref.voice];
    if (voiceId === undefined) throw new Error(`${ref.id}: rola głosu "${ref.voice}" nie ma wpisu w voices.json.`);
    return voiceId;
  };
  const languageOf = (ref: NarrationRef) => languageOfLocale(ref.locale, params.language);
  const hashOf = (ref: NarrationRef) =>
    narrationHash({ text: ttsInputOf(ref), model: params.model, language: languageOf(ref), voiceId: voiceIdOf(ref) });
  const only = params.only && params.only.length > 0 ? new Set(params.only) : null;
  const selected = refs.filter((ref) => !only || only.has(ref.blockId));
  if (only) {
    const unknown = [...only].filter((blockId) => !refs.some((ref) => ref.blockId === blockId));
    if (unknown.length > 0) throw new Error(`--only: brak narracji w blokach: ${unknown.join(', ')}.`);
  }
  for (const ref of selected) {
    if (!ref.secret) {
      ref.key = audioKey({ slug, version: params.version, blockId: ref.blockId, hash: hashOf(ref) });
      continue;
    }
    // Nagranie pola tajnego (B-135): ta sama losowa nazwa, dopóki tekst, głos, model i język (skrót we wpisie locka) się nie zmienią;
    // inaczej - nowa losowa nazwa (stary plik zostaje: starsze wersje kursu mogą na niego wskazywać).
    const previous = lock?.entries[ref.id];
    const prefix = `audio/${slug}/${params.version}/${ref.blockId}/`;
    const reuse = previous && previous.secret === true && previous.hash === hashOf(ref) && lock!.audioVersion === params.version && previous.key.startsWith(prefix);
    ref.key = reuse ? previous!.key : secretAudioKey({ slug, version: params.version, blockId: ref.blockId, name: randomBytes(16).toString('hex') });
  }
  // --only dopisuje do istniejącej partii: wpisy niewybranych narracji zostają ze starego locka, więc parametry partii muszą się zgadzać.
  // Głos nie jest już parametrem partii (każdy wpis ma własny voiceId, D-082), więc tu tylko wersja, model i język.
  if (only && lock && !params.dryRun) {
    const same = lock.audioVersion === params.version && lock.model === params.model && lock.language === params.language;
    if (!same) throw new Error('--only wymaga tej samej wersji partii, modelu i języka co audio.lock.json; zmiana któregoś wymaga pełnego przebiegu (bez --only).');
  }

  if (lock && lock.audioVersion !== params.version) {
    say(params.output, `Uwaga: moduł ma już audio w wersji partii "${lock.audioVersion}", generujesz "${params.version}" (stare pliki zostają w magazynie: starsze wersje kursu na nie wskazują).`);
  }

  // 2. Które nagrania już są. Dry-run NIE dotyka magazynu ani sieci: za "istniejące" uznaje te, na które moduł już wskazuje (audioUrl + czasy).
  const cachedIds = new Set<string>();
  const sidecars = new Map<string, Sidecar>();
  for (const ref of selected) {
    if (params.dryRun) {
      const current = ref.holder;
      // Ze spokenText (i w polu tajnym) cues są ŚWIADOMIE nieobecne (patrz punkt 5.) - "już wygenerowane" nie może wymagać ich obecności.
      const cuesOk = ref.spokenText || ref.secret ? current.cues === undefined : Array.isArray(current.cues);
      if (current.audioUrl === ref.key && typeof current.durationMs === 'number' && cuesOk) cachedIds.add(ref.id);
      continue;
    }
    if (ref.secret) {
      // Pole tajne (B-135): bez sidecara - nagranie jest, gdy plik istnieje, a lock zna jego długość (ten sam losowy klucz).
      const entry = lock?.entries[ref.id];
      if (entry && entry.key === ref.key && (await params.store.head(ref.key))) {
        sidecars.set(ref.id, { hash: entry.hash, model: params.model, language: languageOf(ref), voiceId: voiceIdOf(ref), bytes: 0, durationMs: entry.durationMs, cues: [] });
        cachedIds.add(ref.id);
      }
      continue;
    }
    const audio = await params.store.head(ref.key);
    const sidecarBytes = audio ? await params.store.get(sidecarKey(ref.key)) : null;
    const sidecar = sidecarBytes ? parseSidecar(sidecarBytes, ref.key, voiceIdOf(ref), ttsInputOf(ref)) : null;
    if (audio && sidecar) {
      sidecars.set(ref.id, sidecar);
      cachedIds.add(ref.id);
    }
  }

  // Narracje o identycznym tekście w jednym bloku dzielą klucz (ten sam plik): planujemy, liczymy i generujemy je raz.
  const firstOfKey = new Set<string>();
  const unique = selected.filter((ref) => !firstOfKey.has(ref.key) && firstOfKey.add(ref.key));
  // Plan/limit znaków liczy to, co faktycznie idzie do ElevenLabs (spokenText, gdy jest) - to ono jest billowane.
  const planned: PlannedNarration[] = unique.map((ref) => ({ blockId: ref.blockId, text: ttsInputOf(ref), cached: cachedIds.has(ref.id) }));
  const summary = summarizePlan(planned);
  say(params.output, formatPlan(summary));
  // Pozycje do wygenerowania z rolą głosu i liczbą znaków (to, co idzie do ElevenLabs).
  for (const ref of unique.filter((candidate) => !cachedIds.has(candidate.id))) {
    say(params.output, `  [${ref.voice}] ${ref.id}: ${ttsInputOf(ref).length} znaków`);
  }
  // Placeholder w voices.json zamiast ID: generowanie tą rolą odrzucone PRZED limitem, potwierdzeniem i jakimkolwiek wywołaniem
  // ElevenLabs (D-082). Dry-run tylko o tym informuje (plan ma pokazać, co by się stało).
  const placeholderRoles = [...new Set(unique.filter((ref) => !cachedIds.has(ref.id) && isPlaceholderVoiceId(voiceIdOf(ref))).map((ref) => ref.voice))];
  if (placeholderRoles.length > 0) {
    const message = `voices.json: rola ${placeholderRoles.map((role) => `"${role}"`).join(', ')} ma placeholder zamiast ID głosu ElevenLabs - wklej prawdziwe ID przed generowaniem.`;
    if (!params.dryRun) throw new Error(message);
    say(params.output, `Uwaga: ${message}`);
  }
  if (params.dryRun) {
    say(params.output, '(--dry-run: bez sieci i bez zapisów; „istniejące” = moduł już wskazuje na to nagranie)');
    return { generated: 0, cached: summary.cached, chars: summary.chars, problems: [], warnings: [] };
  }

  // 3. Limit znaków i potwierdzenie PRZED pierwszym wywołaniem ElevenLabs.
  enforceMaxChars(summary, params.maxChars);
  if (summary.toGenerate > 0) {
    if (!params.tts) throw new Error('Brak dostawcy TTS (klucz ElevenLabs) do wygenerowania brakujących nagrań.');
    const ok = await confirm('Kontynuować?', { yes: params.yes, input: params.input, output: params.output });
    if (!ok) throw new Error('Przerwano: brak potwierdzenia (nic nie wygenerowano).');
  }

  // 4. Generowanie (kolejno). Błąd przerywa przebieg BEZ zmiany module.json; wygenerowane pliki zostają i drugi przebieg ich nie powtórzy -
  // POZA nagraniami pól tajnych: ich losowa nazwa trafia do locka dopiero na końcu przebiegu, więc po przerwaniu drugi przebieg nagra je pod
  // nową nazwą (stary plik zostaje w magazynie jako nieznaleźny sierota; koszt - ponownie rozliczone znaki jednego przyznania).
  let generated = 0;
  let index = 0;
  for (const ref of unique) {
    index += 1;
    if (cachedIds.has(ref.id)) continue;
    const spoken = ttsInputOf(ref);
    const voiceId = voiceIdOf(ref);
    // Losowa nazwa nagrania pola tajnego nie trafia do logu (log bywa wklejany do PR) - jest w module.json i locku.
    say(params.output, `[${index}/${unique.length}] [${ref.voice}] ${ref.id}: ${spoken.length} znaków -> ${ref.secret ? '(nazwa tajna, w locku)' : ref.key}`);
    let result;
    try {
      result = await params.tts!.synthesize({ text: spoken, voiceId, model: params.model, language: languageOf(ref) });
    } catch (error) {
      throw new Error(`Blok "${ref.blockId}" (${ref.id}): ${(error as Error).message}`);
    }
    let cues;
    try {
      // Zawsze ze spoken (to, co naprawdę wybrzmiało w nagraniu - inaczej alignmentToCues rzuca, bo znaki się nie zgadzają).
      // Gdy blok ma spokenText, napisy z TEJ funkcji nie trafiają do klienta (patrz niżej, punkt 5) - liczy się tylko durationMs.
      cues = alignmentToCues(spoken, result.alignment);
    } catch (error) {
      throw new Error(`Blok "${ref.blockId}" (${ref.id}): napisy z timestampów: ${(error as Error).message}`);
    }
    const sidecar: Sidecar = {
      hash: ref.secret ? hashOf(ref) : hashFromKey(ref.key),
      model: params.model,
      language: languageOf(ref),
      voiceId,
      bytes: result.audio.byteLength,
      durationMs: cues.durationMs,
      cues: ref.secret ? [] : cues.cues,
    };
    if (ref.secret) {
      // Pole tajne (B-135): tylko nagranie - bez sidecara (napisy zdradzałyby tekst przyznania każdemu, kto zna klucz).
      const stale = (await params.store.head(ref.key)) !== null;
      await params.store.put(ref.key, result.audio, { contentType: AUDIO_CONTENT_TYPE, cacheControl: IMMUTABLE_CACHE }, stale);
      sidecars.set(ref.id, sidecar);
      generated += 1;
      continue;
    }
    // Para nagranie + sidecar musi być spójna: gdy któryś z plików istniał (przerwany przebieg, uszkodzony sidecar), zastępujemy OBA nowym wynikiem.
    const stale = (await params.store.head(ref.key)) !== null || (await params.store.head(sidecarKey(ref.key))) !== null;
    if (stale) say(params.output, '  (niepełna para nagranie + sidecar: zastępuję ją spójnym wynikiem)');
    await params.store.put(ref.key, result.audio, { contentType: AUDIO_CONTENT_TYPE, cacheControl: IMMUTABLE_CACHE }, stale);
    await params.store.put(sidecarKey(ref.key), encode(sidecar), { contentType: JSON_CONTENT_TYPE, cacheControl: IMMUTABLE_CACHE }, stale);
    sidecars.set(ref.id, sidecar);
    generated += 1;
  }
  // Duplikaty (ten sam klucz) dostają wynik pierwszej narracji.
  const byKey = new Map(unique.map((ref) => [ref.key, sidecars.get(ref.id)!] as const));

  // 5. Wpis wyników do modułu (walidowany PRZED zapisem), lockfile i manifest.
  for (const ref of selected) {
    const sidecar = byKey.get(ref.key)!;
    sidecars.set(ref.id, sidecar);
    ref.holder.audioUrl = ref.key;
    ref.holder.durationMs = sidecar.durationMs;
    // Napisy/cues ZAWSZE z tekstu wyświetlanego: gdy blok ma spokenText, sidecar.cues to fragmenty tego, co WYBRZMIAŁO
    // (inny tekst niż na ekranie) i NIE mogą trafić do klienta jako podpis - zostają bez cues, odtwarzacz sam podzieli
    // narration.text proporcjonalnie do czasu (istniejący fallback, patrz NarrationPlayer). Bez spokenText - jak dotąd.
    if (ref.spokenText || ref.secret) delete ref.holder.cues;
    else ref.holder.cues = sidecar.cues;
  }
  contentNode.parseModule(raw);
  const entries: Record<string, LockEntry> = only && lock ? { ...lock.entries } : {};
  for (const ref of selected) {
    // hash/textSha z tego, co poszło do TTS (spokenText, gdy jest) - zmiana samego tekstu wyświetlanego (bez zmiany
    // spokenText) nie unieważnia nagrania; zmiana spokenText (albo text, gdy spokenText nie ma) - unieważnia.
    entries[ref.id] = {
      // Pole tajne: klucz losowy, więc skrót wejścia TTS osobno (z niego --check i ponowne użycie nazwy).
      hash: ref.secret ? hashOf(ref) : hashFromKey(ref.key),
      key: ref.key,
      textSha: textSha(ttsInputOf(ref)),
      durationMs: sidecars.get(ref.id)!.durationMs,
      voice: ref.voice,
      voiceId: voiceIdOf(ref),
      ...(ref.secret ? { secret: true as const } : {}),
      ...(ref.locale !== DEFAULT_LOCALE ? { language: languageOf(ref) } : {}),
    };
  }
  // --only na locku w wersji 1: wpisy niewybranych narracji nie mają voiceId - uzupełniamy głosem partii, żeby lockVersion 2 był pełny.
  for (const entry of Object.values(entries)) {
    if (entry.voiceId === undefined && lock) Object.assign(entry, { voice: entry.voice ?? 'narrator', voiceId: entryVoiceId(entry, lock) });
  }
  const nextLock: Lock = { lockVersion: 2, slug, audioVersion: params.version, model: params.model, language: params.language, entries };
  // Głosy użyte w partii (rola -> posortowane voiceId), informacyjnie w publicznym manifeście. Tablica, nie jedno ID: po --only ze
  // zmienionym ID roli ta sama rola może mieć w partii dwa głosy - manifest ma to pokazać, nie ukryć (code review D-082).
  // Per język (B-146): rola z osobnym głosem EN to nie „kilka głosów w partii” - klucz `rola` dla pl, `rola@<język>` dla innych.
  const usedVoices: Record<string, string[]> = {};
  for (const [id, entry] of Object.entries(entries)) {
    const locale = /@([a-z]{2})$/.exec(id)?.[1];
    const ids = (usedVoices[locale ? `${entry.voice!}@${locale}` : entry.voice!] ??= []);
    if (!ids.includes(entry.voiceId!)) ids.push(entry.voiceId!);
  }
  for (const [role, ids] of Object.entries(usedVoices)) {
    ids.sort();
    if (ids.length > 1) say(params.output, `Uwaga: rola "${role}" ma w partii nagrania kilkoma głosami (${ids.join(', ')}) - pełny przebieg bez --only ujednolici.`);
  }
  const moduleChanged = await writeIfChanged(modulePath, encode(raw));
  const lockChanged = await writeIfChanged(lockPath, encode(nextLock));

  // Manifest jest PUBLICZNY: bez ścieżek pól (mapowanie narracja -> plik trzyma tylko module.json i audio.lock.json w repo). Tylko klucze
  // plików (blockId i skrót są w nazwie), posortowane, żeby dwa przebiegi dawały identyczny plik.
  // Nagrania pól tajnych (B-135) NIE trafiają do publicznego manifestu - inaczej losowa nazwa byłaby do znalezienia bez trafienia.
  const files = [...new Set(Object.values(entries).filter((entry) => !entry.secret).map((entry) => entry.key))].sort();
  const manifest = { manifestVersion: 2, slug, audioVersion: params.version, model: params.model, language: params.language, voices: usedVoices, files };
  const manifestBytes = encode(manifest);
  const existing = await params.store.get(manifestKey(slug, params.version));
  if (!existing || Buffer.compare(Buffer.from(existing), Buffer.from(manifestBytes)) !== 0) {
    await params.store.put(manifestKey(slug, params.version), manifestBytes, { contentType: JSON_CONTENT_TYPE, cacheControl: MUTABLE_CACHE }, true);
  }
  say(params.output, `Gotowe: wygenerowano ${generated}, istniejących ${summary.cached}. module.json ${moduleChanged ? 'zaktualizowany' : 'bez zmian'}, audio.lock.json ${lockChanged ? 'zaktualizowany' : 'bez zmian'}.`);
  return { generated, cached: summary.cached, chars: summary.chars, problems: [], warnings: [] };
}

/** --check: OFFLINE (bez magazynu, kluczy i sieci). Sprawdza, że każda narracja ma nagranie zgodne z JEJ AKTUALNYM tekstem (skrót z lockfile). */
function checkOffline(refs: NarrationRef[], lock: Lock | null, params: PipelineParams, orphans: string[]): PipelineResult {
  const problems: string[] = [];
  if (!lock) {
    problems.push('Brak audio.lock.json: uruchom generowanie audio dla modułu.');
  } else {
    for (const ref of refs) {
      // Każda pozycja z rolą głosu (D-082): autor od razu widzi, którym głosem trzeba ją nagrać.
      const label = `[${ref.voice}] ${ref.id}`;
      const voiceId = voicesOf(params, ref.locale)[ref.voice];
      const entry = lock.entries[ref.id];
      if (!entry) {
        problems.push(`${label}: brak nagrania w audio.lock.json.`);
        continue;
      }
      if (voiceId === undefined || isPlaceholderVoiceId(voiceId)) {
        problems.push(`${label}: rola głosu ma placeholder w voices.json (nie da się sprawdzić ani nagrać).`);
        continue;
      }
      // Skrót obejmuje voiceId + model + język + tekst: zmieniony głos (ID roli w voices.json albo sama rola w treści) = nagranie nieaktualne.
      // Język wpisu musi odpowiadać kluczowi (B-146): `pl` bez pola, inne języki z polem równym sufiksowi (ręcznie poprawiony lock = błąd).
      if (entry.language !== (ref.locale === DEFAULT_LOCALE ? undefined : ref.locale)) {
        problems.push(`${label}: język wpisu w audio.lock.json nie zgadza się z językiem narracji (wygeneruj ponownie).`);
        continue;
      }
      if (entryVoiceId(entry, lock) !== voiceId) {
        problems.push(`${label}: głos (rola lub ID w voices.json) zmieniony od ostatniego generowania (nagranie nieaktualne).`);
        continue;
      }
      const expected = narrationHash({ text: ttsInputOf(ref), model: lock.model, language: languageOfLocale(ref.locale, lock.language), voiceId });
      if (entry.hash !== expected || entry.textSha !== textSha(ttsInputOf(ref))) {
        problems.push(`${label}: tekst narracji zmieniony od ostatniego generowania (nagranie nieaktualne).`);
        continue;
      }
      const holder = ref.holder;
      if (ref.secret && (entry.secret !== true || !/\/[0-9a-f]{32}\.mp3$/.test(entry.key))) {
        problems.push(`${label}: nagranie pola tajnego bez losowej nazwy w audio.lock.json (wygeneruj ponownie).`);
        continue;
      }
      // Ze spokenText (i w polu tajnym) cues są ŚWIADOMIE nieobecne w module.json (patrz runPipeline, punkt 5.) - wymagamy ich BRAKU.
      const cuesOk = ref.spokenText || ref.secret ? holder.cues === undefined : Array.isArray(holder.cues);
      if (holder.audioUrl !== entry.key || holder.durationMs !== entry.durationMs || !cuesOk) {
        problems.push(`${label}: audioUrl/durationMs/cues w module.json nie zgadzają się z audio.lock.json.`);
      }
    }
    const known = new Set(refs.map((ref) => ref.id));
    for (const id of Object.keys(lock.entries)) if (!known.has(id)) problems.push(`${id}: wpis w audio.lock.json bez narracji w module (usuń albo wygeneruj ponownie).`);
  }
  const warnings = orphans.map((id) => `${id}: narracja bez tekstu ma jeszcze audioUrl/cues (osierocone nagranie; usuń pola audio albo przywróć tekst).`);
  for (const problem of problems) say(params.output, `BŁĄD: ${problem}`);
  for (const warning of warnings) say(params.output, `OSTRZEŻENIE: ${warning}`);
  if (problems.length === 0) say(params.output, `OK: ${refs.length} narracji ma aktualne nagrania (sprawdzono offline).`);
  return { generated: 0, cached: refs.length - problems.length, chars: 0, problems, warnings };
}
