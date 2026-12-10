import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../redis/redis.service';
import { Group } from './results-aggregation';

/** Domyślny czas życia migawki agregatów: godzina (decyzja właściciela produktu 2026-09-20). */
export const DEFAULT_RESULTS_CACHE_TTL_SECONDS = 3600;
const LOCAL_MAX_ENTRIES = 500;

export interface ResultsSnapshot {
  /**
   * Stan na chwilę (ms od epoki) - pokazywany w UI jako "dane z godz.". Przy włączonym cache to POCZĄTEK okna (pełna godzina,
   * `floor(now / TTL) * TTL`), a migawka zawiera wyłącznie zdarzenia do tej chwili (B-222), niezależnie od tego, kiedy w oknie
   * policzyło ją pierwsze żądanie. Przy wyłączonym cache (TTL 0) - chwila żądania.
   */
  computedAt: number;
  /** Statystyki per dział: WYŁĄCZNIE liczby (dostarczono, kliknęło, ...) i nazwa działu; żadnych danych o osobach. */
  groups: Group[];
}

/**
 * Migawka agregatów wyników symulacji odświeżana NIE częściej niż raz na godzinę. Okna są WSPÓLNE dla wszystkich kluczy (pełne
 * godziny UTC: `floor(now / TTL)`), a migawka to stan NA POCZĄTEK okna - funkcja liczenia dostaje tę chwilę i pomija późniejsze
 * zdarzenia (B-222). Przegląd, strona kampanii i lista kampanii jednej organizacji pokazują więc ten sam stan, a moment
 * pierwszego żądania w oknie niczego nie zmienia: nie da się zebrać kilku odczytów na godzinę, odpytując różne widoki (z dokładnością
 * do zapisów zatwierdzonych kilka sekund po granicy ze znacznikiem sprzed niej). Cel: wzrost licznika w grupie >= 3 osób
 * ("zgłosiło" +1 zaraz po tym, jak ktoś powiedział, że zgłosił) nie może być obserwowalny w czasie rzeczywistym - to jedno tanie
 * ograniczenie kanału różnicowania w czasie
 * (docs/phishing-simulations.md). Dotyczy WYŁĄCZNIE agregatów (widok per dział, CSV agregatów, KPI); widok osobowy jest
 * audytowany i czytany bez opóźnienia.
 *
 * Bezpieczeństwo: klucz zawiera organizationId z JWT (izolacja tenantów), a wartość to same liczby per dział. Cache jest
 * odczytywany DOPIERO po sprawdzeniu roli, statusu i istnienia kampanii w bazie - nie zastępuje autoryzacji.
 * Redis (wspólny dla instancji API), z rezerwą w pamięci procesu, gdy jest niedostępny; równoległe żądania o ten sam klucz
 * dzielą jedno przeliczenie.
 *
 * RESULTS_CACHE_TTL_SECONDS: domyślnie 3600; 0 = wyłączony (domyślnie w NODE_ENV=test, jak BACKGROUND_JOBS_ENABLED).
 */
// reportedAfterAnalysis (D-288): migawki sprzed wdrożenia nie mają pola - odrzucone jako niepełne i przeliczone.
const STAT_KEYS = ['delivered', 'clicked', 'submitted', 'reported', 'reportedAfterClick', 'reportedAfterAnalysis'] as const;

/** Kształt grupy z Redisa: wartość uszkodzona albo podsunięta (np. po kompromitacji Redisa) jest odrzucana, a migawka przeliczana. */
function isValidGroup(group: unknown): group is Group {
  const value = group as Group | null;
  if (!value || typeof value !== 'object' || typeof value.key !== 'string' || typeof value.name !== 'string') return false;
  if (value.departmentId !== null && typeof value.departmentId !== 'string') return false;
  return !!value.stats && STAT_KEYS.every((key) => Number.isInteger(value.stats[key]) && value.stats[key] >= 0);
}

/**
 * Czas życia migawki i opóźnienia obserwacji zmian (ms) z RESULTS_CACHE_TTL_SECONDS: domyślnie godzina, 0 = wyłączone
 * (domyślnie w NODE_ENV=test). Wartość nieprawidłowa = bezpieczna domyślna (opóźnienie zostaje), nie wyłączenie ochrony.
 * Używane też przez widok zgłoszeń kierownika działu (to samo opóźnienie), więc jedno miejsce konfiguracji.
 */
export function resolveResultsCacheTtlMs(config: ConfigService): number {
  const raw = config.get<string>('RESULTS_CACHE_TTL_SECONDS')?.trim();
  let seconds: number;
  if (!raw) {
    seconds = config.get<string>('NODE_ENV') === 'test' ? 0 : DEFAULT_RESULTS_CACHE_TTL_SECONDS;
  } else {
    const parsed = Number(raw);
    seconds = Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_RESULTS_CACHE_TTL_SECONDS;
  }
  return Math.floor(seconds) * 1000;
}

@Injectable()
export class ResultsSnapshotCache {
  readonly ttlMs: number;
  private readonly local = new Map<string, ResultsSnapshot>();
  private readonly inflight = new Map<string, Promise<ResultsSnapshot>>();

  constructor(
    config: ConfigService,
    private readonly redis: RedisService,
  ) {
    this.ttlMs = resolveResultsCacheTtlMs(config);
  }

  /** Początek okna migawki dla `now` (wspólny dla wszystkich kluczy): `floor(now / TTL) * TTL`. */
  windowStart(now: Date): Date {
    return new Date(Math.floor(now.getTime() / this.ttlMs) * this.ttlMs);
  }

  /**
   * Migawka klucza dla okna, w którym leży `now`: z cache, jeśli policzona dla tego samego okna; w przeciwnym razie przeliczona i
   * zapisana. `compute(asOf)` MUSI pominąć zdarzenia późniejsze niż `asOf` (początek okna); `asOf = null` (cache wyłączony) = bez
   * filtra czasu - stan na chwilę żądania.
   */
  async get(key: string, compute: (asOf: Date | null) => Promise<Group[]>, now: Date = new Date()): Promise<ResultsSnapshot> {
    if (this.ttlMs <= 0) {
      return { computedAt: now.getTime(), groups: await compute(null) };
    }
    const asOf = this.windowStart(now);
    const cached = await this.read(key);
    if (cached && cached.computedAt === asOf.getTime()) {
      return cached;
    }
    // Wspólne przeliczenie tylko dla tego samego okna (żądanie z innym zegarem nie dostaje cudzego okna).
    const inflightKey = `${key}@${asOf.getTime()}`;
    const pending = this.inflight.get(inflightKey);
    if (pending) {
      return pending;
    }
    const created = (async () => {
      const snapshot: ResultsSnapshot = { computedAt: asOf.getTime(), groups: await compute(asOf) };
      await this.write(key, snapshot);
      return snapshot;
    })().finally(() => this.inflight.delete(inflightKey));
    this.inflight.set(inflightKey, created);
    return created;
  }

  private redisKey(key: string): string {
    return this.redis.key('results-snapshot', key);
  }

  private async read(key: string): Promise<ResultsSnapshot | null> {
    if (this.redis.client && this.redis.isAvailable()) {
      try {
        const raw = await this.redis.client.get(this.redisKey(key));
        this.redis.reportSuccess();
        return raw ? this.parse(raw) : null;
      } catch (error) {
        this.redis.reportFailure(error as Error);
      }
    }
    return this.local.get(key) ?? null;
  }

  private async write(key: string, snapshot: ResultsSnapshot): Promise<void> {
    this.local.set(key, snapshot);
    if (this.local.size > LOCAL_MAX_ENTRIES) {
      const oldest = this.local.keys().next().value as string;
      this.local.delete(oldest);
    }
    if (this.redis.client && this.redis.isAvailable()) {
      try {
        // EX z zapasem: świeżość rozstrzyga computedAt, EX tylko sprząta klucze.
        await this.redis.client.set(this.redisKey(key), JSON.stringify(snapshot), 'EX', Math.ceil(this.ttlMs / 1000) + 60);
        this.redis.reportSuccess();
      } catch (error) {
        this.redis.reportFailure(error as Error);
      }
    }
  }

  private parse(raw: string): ResultsSnapshot | null {
    try {
      const value = JSON.parse(raw) as ResultsSnapshot;
      return typeof value?.computedAt === 'number' && Array.isArray(value.groups) && value.groups.every(isValidGroup) ? value : null;
    } catch {
      return null;
    }
  }
}
