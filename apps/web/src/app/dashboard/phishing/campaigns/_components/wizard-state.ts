import type { AudienceType } from '@/lib/phishing-types';

// Stan kreatora kampanii (D-296): krok w adresie (`?krok=1..4`, wstecz w przeglądarce cofa krok) i szkic w sessionStorage.
// W sessionStorage trzymamy WYŁĄCZNIE identyfikatory (szablon, rodzaj grona, działy) - bez nazwy kampanii, osób i okna: to dane
// wpisane przez administratora, a szkic ma tylko oszczędzić ponownego klikania po odświeżeniu karty.

export const WIZARD_STEP_COUNT = 4;
export const WIZARD_STEP_PARAM = 'krok';
/** Szkic z serwera otwarty w kreatorze (D-357): `?szkic=<id>` - czyta go strona kreatora, dopisuje pierwszy „Zapisz szkic”. */
export const WIZARD_SERVER_DRAFT_PARAM = 'szkic';
export const WIZARD_DRAFT_KEY = 'unfooly:kreator-kampanii';

/** `?krok=N` (1..4) -> indeks kroku 0..3; wszystko inne -> 0. */
export function parseWizardStep(value: string | null): number {
  if (!value || !/^[1-9]$/.test(value)) return 0;
  return Math.min(Number(value), WIZARD_STEP_COUNT) - 1;
}

/** Adres kroku z zachowaniem pozostałych parametrów (np. `?szablon=`); krok 1 bez parametru. */
export function wizardStepSearch(current: string, step: number): string {
  const params = new URLSearchParams(current);
  if (step <= 0) params.delete(WIZARD_STEP_PARAM);
  else params.set(WIZARD_STEP_PARAM, String(step + 1));
  const query = params.toString();
  return query ? `?${query}` : '';
}

export type WizardDraft = { templateId: string | null; audienceType: AudienceType; departmentIds: string[] };

const AUDIENCE_TYPES: AudienceType[] = ['ALL', 'DEPARTMENTS', 'USERS'];

/**
 * Szkic z sessionStorage - nieufnie: zły JSON, obce pola i identyfikatory spoza bieżących list (usunięty szablon, dział) są odrzucane.
 */
export function parseWizardDraft(raw: string | null, templateIds: string[], departmentIds: string[]): WizardDraft | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const draft = data as Record<string, unknown>;
  const templateId = typeof draft.templateId === 'string' && templateIds.includes(draft.templateId) ? draft.templateId : null;
  const audienceType = AUDIENCE_TYPES.includes(draft.audienceType as AudienceType) ? (draft.audienceType as AudienceType) : 'ALL';
  const ids = Array.isArray(draft.departmentIds)
    ? [...new Set(draft.departmentIds.filter((id): id is string => typeof id === 'string' && departmentIds.includes(id)))]
    : [];
  return { templateId, audienceType, departmentIds: ids };
}
