import { renderTemplate } from '../../email/templates';
import { riskGroupMembers } from '../dashboard-insights';
import {
  auditValue,
  isReactionActive,
  latestClickedCampaign,
  needsTarget,
  overdueEventKey,
  overdueWeek,
  reactionCandidates,
  reactionTarget,
  runKey,
  settingChanged,
  withoutClaimed,
} from './risk-group-reactions';

const DAY = 24 * 3_600_000;
// 10.06.2030, 9:15 w Warszawie (UTC+2).
const NOW = new Date('2030-06-10T07:15:00Z');
const TZ = 'Europe/Warsaw';
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
// Termin z UI = koniec dnia w strefie (D-232): koniec dnia `days` dni temu w Warszawie.
const dueEndOfDayAgo = (days: number) => new Date(Date.UTC(2030, 5, 10 - days, 21, 59, 59, 999));

const click = (userId: string, campaignId: string, sentDaysAgo: number, clickedAt?: Date) => ({
  userId,
  campaignId,
  sentAt: ago(sentDaysAgo),
  clickedAt: clickedAt ?? new Date(ago(sentDaysAgo).getTime() + 60_000),
  reportedAt: null,
});
const user = (id: string, status: 'ACTIVE' | 'INVITED' = 'ACTIVE', activatedDaysAgo = 400) => ({
  id,
  status,
  emailVerifiedAt: status === 'ACTIVE' ? ago(activatedDaysAgo) : null,
  createdAt: ago(activatedDaysAgo),
});

describe('reakcje automatyczne grup ryzyka (D-244) - logika', () => {
  it('cel reakcji: kurs dla grup kliknięć, ścieżka dla nowych, brak dla zaległych; włączona bez celu = „wybierz ponownie”', () => {
    expect(reactionTarget('FIRST_CLICK')).toBe('COURSE');
    expect(reactionTarget('REPEAT_CLICK')).toBe('COURSE');
    expect(reactionTarget('NEW_EMPLOYEES')).toBe('PATH');
    expect(reactionTarget('OVERDUE_TRAINING')).toBe('NONE');

    expect(needsTarget({ group: 'FIRST_CLICK', enabled: true, courseId: null, pathId: null })).toBe(true);
    expect(needsTarget({ group: 'FIRST_CLICK', enabled: false, courseId: null, pathId: null })).toBe(false);
    expect(needsTarget({ group: 'NEW_EMPLOYEES', enabled: true, courseId: null, pathId: null })).toBe(true);
    expect(needsTarget({ group: 'OVERDUE_TRAINING', enabled: true, courseId: null, pathId: null })).toBe(false);
    expect(isReactionActive({ group: 'OVERDUE_TRAINING', enabled: true, courseId: null, pathId: null })).toBe(true);
    expect(isReactionActive({ group: 'REPEAT_CLICK', enabled: true, courseId: 'c1', pathId: null })).toBe(true);
    expect(isReactionActive({ group: 'REPEAT_CLICK', enabled: true, courseId: null, pathId: null })).toBe(false);
  });

  it('klucz zdarzenia kliknięć: najnowsza widoczna kliknięta kampania (wg wysyłki); kliknięcie po visibleUntil i spoza 180 dni się nie liczy', () => {
    const visibleUntil = new Date(NOW.getTime() - 3_600_000);
    const latest = latestClickedCampaign(
      [
        click('u1', 'c-old', 40),
        click('u1', 'c-new', 5),
        // u2: świeże kliknięcie (10 minut temu) jeszcze niewidoczne - zostaje starsza kampania.
        click('u2', 'c-old', 40),
        { ...click('u2', 'c-fresh', 0, new Date(NOW.getTime() - 10 * 60_000)), sentAt: new Date(NOW.getTime() - 20 * 60_000) },
        // u3: wysyłka sprzed 200 dni - poza oknem.
        click('u3', 'c-ancient', 200),
        // u4: dwie kampanie wysłane w tej samej chwili - większe id (deterministycznie).
        click('u4', 'c-a', 10),
        click('u4', 'c-b', 10),
      ],
      NOW,
      visibleUntil,
    );
    expect(Object.fromEntries(latest)).toEqual({ u1: 'c-new', u2: 'c-old', u4: 'c-b' });
  });

  it('tygodnie po terminie w dniach kalendarzowych strefy: D+1..D+6 => 0, D+7 => 1, D+13 => 1, D+14 => 2; przyszły termin => 0', () => {
    expect(overdueWeek(dueEndOfDayAgo(1), NOW, TZ)).toBe(0);
    expect(overdueWeek(dueEndOfDayAgo(6), NOW, TZ)).toBe(0);
    expect(overdueWeek(dueEndOfDayAgo(7), NOW, TZ)).toBe(1);
    expect(overdueWeek(dueEndOfDayAgo(13), NOW, TZ)).toBe(1);
    expect(overdueWeek(dueEndOfDayAgo(14), NOW, TZ)).toBe(2);
    expect(overdueWeek(dueEndOfDayAgo(0), NOW, TZ)).toBe(0);
    expect(overdueWeek(new Date(NOW.getTime() + 3 * DAY), NOW, TZ)).toBe(0);
    // Zmiana czasu (koniec marca) nie przesuwa tygodnia: termin 25.03, „dziś” 1.04 = 7 dni.
    expect(overdueWeek(new Date('2030-03-25T22:59:59.999Z'), new Date('2030-04-01T07:00:00Z'), TZ)).toBe(1);
    expect(overdueEventKey('a1', dueEndOfDayAgo(7), 1)).toBe('a1:2030-06-03T21:59:59.999Z:1');
  });

  it('kto dostaje którą reakcję: tylko członkowie grupy z kontem ACTIVE i tylko włączone grupy; zaległe - przypisania od pełnego tygodnia', () => {
    const users = [user('u1'), user('u2'), user('u3', 'INVITED'), user('u4', 'ACTIVE', 3), user('u5'), user('u6')];
    const clicks = [click('u1', 'c1', 20), click('u2', 'c1', 20), click('u2', 'c2', 100), click('u3', 'c1', 20)];
    const assignments = [
      { userId: 'u5', status: 'NOT_STARTED' as const, dueDate: dueEndOfDayAgo(8) },
      { userId: 'u6', status: 'IN_PROGRESS' as const, dueDate: dueEndOfDayAgo(2) },
    ];
    const members = riskGroupMembers({ users, clicks, assignments }, NOW, NOW);
    const overdue = [
      { id: 'a5', userId: 'u5', dueDate: dueEndOfDayAgo(8) },
      { id: 'a6', userId: 'u6', dueDate: dueEndOfDayAgo(2) },
      // Przypisanie osoby spoza grupy (np. zaległość nieobowiązkowa) - pominięte.
      { id: 'a1', userId: 'u1', dueDate: dueEndOfDayAgo(8) },
    ];
    const input = { members, users, latestClick: latestClickedCampaign(clicks, NOW, NOW), pathId: 'p1', overdue, now: NOW, timeZone: TZ };

    const all = reactionCandidates({ ...input, active: new Set(['FIRST_CLICK', 'REPEAT_CLICK', 'OVERDUE_TRAINING', 'NEW_EMPLOYEES'] as const) });
    // u3 (INVITED) kliknął, ale nie dostaje kursu; u2 - powtórne kliknięcie, klucz = najnowsza kampania (c1, wysłana 20 dni temu).
    expect(all.FIRST_CLICK).toEqual([{ userId: 'u1', eventKey: 'c1' }]);
    expect(all.REPEAT_CLICK).toEqual([{ userId: 'u2', eventKey: 'c1' }]);
    expect(all.NEW_EMPLOYEES).toEqual([{ userId: 'u4', eventKey: 'p1' }]);
    // u6 - tylko 2 dni po terminie (jednorazowe przypomnienie D-233), u5 - pierwszy tydzień.
    expect(all.OVERDUE_TRAINING).toEqual([{ userId: 'u5', eventKey: overdueEventKey('a5', dueEndOfDayAgo(8), 1), assignmentId: 'a5' }]);

    const onlyRepeat = reactionCandidates({ ...input, active: new Set(['REPEAT_CLICK'] as const) });
    expect(onlyRepeat.FIRST_CLICK).toEqual([]);
    expect(onlyRepeat.OVERDUE_TRAINING).toEqual([]);
    expect(onlyRepeat.NEW_EMPLOYEES).toEqual([]);
    expect(onlyRepeat.REPEAT_CLICK).toHaveLength(1);

    // Bez ścieżki (usunięta) - nowi pracownicy bez reakcji.
    expect(reactionCandidates({ ...input, pathId: null, active: new Set(['NEW_EMPLOYEES'] as const) }).NEW_EMPLOYEES).toEqual([]);
  });

  it('dedup: wykonane zdarzenie pomijane, nowe zdarzenie tej samej osoby (inna kampania, kolejny tydzień) - nie', () => {
    const claimed = new Set([runKey('FIRST_CLICK', 'u1', 'c1'), runKey('OVERDUE_TRAINING', 'u5', 'a5:x:1')]);
    expect(withoutClaimed('FIRST_CLICK', [{ userId: 'u1', eventKey: 'c1' }, { userId: 'u1', eventKey: 'c2' }], claimed)).toEqual([{ userId: 'u1', eventKey: 'c2' }]);
    // Ta sama osoba i klucz w innej grupie to inne zdarzenie.
    expect(withoutClaimed('REPEAT_CLICK', [{ userId: 'u1', eventKey: 'c1' }], claimed)).toHaveLength(1);
    expect(withoutClaimed('OVERDUE_TRAINING', [{ userId: 'u5', eventKey: 'a5:x:2' }], claimed)).toHaveLength(1);
  });

  it('dziennik zmian: tylko pola ustawienia; zapis bez zmian nie trafia do dziennika', () => {
    const before = { group: 'FIRST_CLICK' as const, enabled: false, courseId: 'c1', pathId: null };
    expect(auditValue(before)).toEqual({ enabled: false, courseId: 'c1', pathId: null });
    expect(auditValue(null)).toBeNull();
    expect(settingChanged(before, { ...before })).toBe(false);
    expect(settingChanged(before, { ...before, enabled: true })).toBe(true);
    expect(settingChanged(null, { group: 'OVERDUE_TRAINING', enabled: false, courseId: null, pathId: null })).toBe(false);
    expect(settingChanged(null, { group: 'OVERDUE_TRAINING', enabled: true, courseId: null, pathId: null })).toBe(true);
  });

  it('mail do administratorów: sama liczba osób (odmiana) i link - bez danych osób', () => {
    const one = renderTemplate('risk-group-reaction-admin', { count: 1, dashboardUrl: 'https://app.test/dashboard' });
    const three = renderTemplate('risk-group-reaction-admin', { count: 3, dashboardUrl: 'https://app.test/dashboard' });
    const twelve = renderTemplate('risk-group-reaction-admin', { count: 12, dashboardUrl: 'https://app.test/dashboard' });
    expect(one?.text).toContain('1 osoba z grupy powtórnych kliknięć dostała kurs');
    expect(three?.text).toContain('3 osoby z grupy powtórnych kliknięć dostały kurs');
    expect(twelve?.text).toContain('12 osób z grupy powtórnych kliknięć dostało kurs');
    expect(three?.html).toContain('https://app.test/dashboard');
    expect(three?.html).not.toMatch(/kampani|symulac/i);
  });
});
