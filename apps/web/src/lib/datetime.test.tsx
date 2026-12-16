import { describe, it, expect, afterEach, vi } from 'vitest';

// Lista kampanii używa routera (menu „•••”, D-302) - poza App Routerem potrzebna atrapa.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/dashboard/phishing/campaigns',
  useSearchParams: () => new URLSearchParams(),
}));
import { renderToString } from 'react-dom/server';
import { render } from '@testing-library/react';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, sep } from 'path';
import CampaignsList from '@/app/dashboard/phishing/campaigns/_components/CampaignsList';
import type { Campaign } from '@/lib/phishing-types';
import {
  DEFAULT_TIMEZONE,
  formatActivity,
  formatDateLong,
  formatDateRange,
  formatDateTime,
  formatDateTimeCompact,
  formatDayMonth,
  formatDayTimeShort,
  formatMonthLabel,
  formatMonthName,
  formatMonthYear,
  formatYear,
  isoToZonedInput,
  shiftMonth,
  weekdayFromMonday,
  zonedInputToIso,
} from './datetime';

const originalTz = process.env.TZ;
afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

// Strefy procesu, w których "serwer" i "przeglądarka" mogą działać: format NIE może od nich zależeć.
const PROCESS_ZONES = ['UTC', 'Europe/Warsaw', 'America/Los_Angeles', 'Asia/Tokyo', 'Pacific/Kiritimati'];

describe('formatDateTime: jawna strefa, niezależna od strefy procesu (SSR vs przeglądarka)', () => {
  it('ta sama chwila daje identyczny tekst niezależnie od TZ procesu; lato CEST (+2) i zima CET (+1)', () => {
    for (const zone of PROCESS_ZONES) {
      process.env.TZ = zone;
      expect(formatDateTime('2026-09-20T08:33:00.000Z')).toBe('20 wrz 2026, 10:33');
      expect(formatDateTime('2027-01-15T08:33:00.000Z')).toBe('15 sty 2027, 09:33');
    }
  });

  it('błąd z zgłoszenia: okno kampanii 08:33-08:43 UTC to 10:33-10:43 w Europe/Warsaw - w KAŻDEJ strefie procesu', () => {
    for (const zone of PROCESS_ZONES) {
      process.env.TZ = zone;
      expect([formatDateTime('2026-09-20T08:33:00.000Z'), formatDateTime('2026-09-20T08:43:00.000Z')]).toEqual(['20 wrz 2026, 10:33', '20 wrz 2026, 10:43']);
    }
  });

  it('jawnie podana strefa działa; przełom doby: 23:30 UTC to już następny dzień w Warszawie', () => {
    expect(formatDateTime('2026-09-20T08:33:00.000Z', 'UTC')).toBe('20 wrz 2026, 08:33');
    expect(formatDateTime('2026-09-20T08:33:00.000Z', 'Asia/Tokyo')).toBe('20 wrz 2026, 17:33');
    expect(formatDateTime('2026-12-31T23:30:00.000Z')).toBe('1 sty 2027, 00:30');
    expect(formatDateLong('2026-12-31T23:30:00.000Z')).toBe('1 stycznia 2027');
    expect(formatYear('2026-12-31T23:30:00.000Z')).toBe('2027');
    expect(formatYear('2026-12-31T23:30:00.000Z', 'UTC')).toBe('2026');
  });

  it('brak wartości => tekst zastępczy; domyślna strefa to Europe/Warsaw', () => {
    expect(formatDateTime(null)).toBe('Brak aktywności');
    expect(formatDateTime(undefined, DEFAULT_TIMEZONE, '-')).toBe('-');
    expect(DEFAULT_TIMEZONE).toBe('Europe/Warsaw');
  });

  it('etykieta miesiąca jest w UTC niezależnie od TZ procesu (miesiąc liczy backend)', () => {
    for (const zone of PROCESS_ZONES) {
      process.env.TZ = zone;
      expect(formatMonthLabel('2026-09')).toBe('wrz 2026');
    }
  });

  it('dni kalendarza symulacji (D-239): nazwa miesiąca, dzień, dzień tygodnia od poniedziałku - niezależnie od TZ procesu', () => {
    for (const zone of PROCESS_ZONES) {
      process.env.TZ = zone;
      expect(formatMonthName('2026-12')).toBe('grudzień');
      expect(formatMonthYear('2026-12')).toBe('grudzień 2026');
      expect(formatDayMonth('2026-12-01')).toBe('1 grudnia');
      expect(weekdayFromMonday('2026-12-01')).toBe(1);
      expect(weekdayFromMonday('2026-12-06')).toBe(6);
      expect(weekdayFromMonday('2026-12-07')).toBe(0);
      expect(formatDayTimeShort('2026-12-14T08:00:00.000Z')).toBe('pon., 14 gru, 09:00');
    }
  });

  it('formatActivity (D-351): dni kalendarzowe w strefie, nie doby', () => {
    const now = new Date('2026-12-16T08:00:00.000Z');
    expect(formatActivity('2026-12-16T07:20:00.000Z', now)).toBe('Dziś, 08:20');
    // 23:30 UTC 15 grudnia to już 16 grudnia w Warszawie; 22:30 UTC to jeszcze 15.
    expect(formatActivity('2026-12-15T23:30:00.000Z', now)).toBe('Dziś, 00:30');
    expect(formatActivity('2026-12-15T22:30:00.000Z', now)).toBe('Wczoraj');
    expect(formatActivity('2026-12-13T12:00:00.000Z', now)).toBe('3 dni temu');
    expect(formatActivity('2026-12-10T12:00:00.000Z', now)).toBe('6 dni temu');
    expect(formatActivity('2026-12-09T12:00:00.000Z', now)).toBe('9 gru 2026');
  });

  it('shiftMonth: w obie strony, także przez granicę roku', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-12', -12)).toBe('2025-12');
    expect(shiftMonth('2026-09', 0)).toBe('2026-09');
  });
});

describe('SSR i klient dają IDENTYCZNY tekst dla tej samej daty', () => {
  const campaign: Campaign = {
    id: 'c1', name: 'Kampania', status: 'SCHEDULED', audienceType: 'ALL', templateName: 'Kurier', subject: 'Paczka', senderName: 'K', senderAddress: null,
    windowStart: '2026-09-20T08:33:00.000Z', windowEnd: '2026-09-20T08:43:00.000Z', createdAt: '2026-09-20T08:00:00.000Z', cancelledAt: null, completedAt: null,
    createdByEmail: 'a@b.pl', counts: { total: 1, pending: 1, sent: 0, failed: 0, uncertain: 0 }, failures: [],
  };
  // Tekst przez parser HTML, nie regex: klasy Tailwinda z `>` w atrybutach (`[&>*]:flex-1`) psuły wycinanie znaczników.
  const text = (html: string) => {
    const box = document.createElement('div');
    box.innerHTML = html;
    box.querySelectorAll('*').forEach((element) => element.append(' '));
    return (box.textContent ?? '').replace(/\s+/g, ' ').trim();
  };

  it('lista kampanii: renderToString (serwer w UTC) == render w DOM (przeglądarka w innej strefie)', () => {
    process.env.TZ = 'UTC';
    const ssr = text(renderToString(<CampaignsList campaigns={[campaign]} />));
    process.env.TZ = 'America/Los_Angeles';
    const client = text(render(<CampaignsList campaigns={[campaign]} />).container.innerHTML);

    expect(ssr).toBe(client);
    // Okno wysyłki w jednej linii (D-293, kolumna „Okno wysyłki” D-302) w strefie organizacji, nie przeglądarki.
    expect(ssr).toContain('20 wrz 2026, 10:33–10:43');
  });

  it('formatDateRange: ten sam dzień z godzinami, różne dni same daty - w strefie organizacji, niezależnie od TZ procesu', () => {
    for (const zone of PROCESS_ZONES) {
      process.env.TZ = zone;
      expect(formatDateRange('2026-09-20T19:03:00.000Z', '2026-09-20T19:13:00.000Z')).toBe('20 wrz 2026, 21:03–21:13');
      expect(formatDateRange('2026-11-16T08:00:00.000Z', '2026-11-19T16:00:00.000Z')).toBe('16–19 lis 2026');
      // 23:30 UTC 31 grudnia to już 1 stycznia w Warszawie - ten sam dzień w strefie organizacji.
      expect(formatDateRange('2026-12-31T23:30:00.000Z', '2027-01-01T00:30:00.000Z')).toBe('1 sty 2027, 00:30–01:30');
      expect(formatDateRange('2026-11-30T08:00:00.000Z', '2026-12-02T08:00:00.000Z')).toBe('30 lis–2 gru 2026');
      expect(formatDateRange('2026-12-30T08:00:00.000Z', '2027-01-02T08:00:00.000Z')).toBe('30 gru 2026–2 sty 2027');
    }
  });

  it('formatDateTimeCompact: cyfry z godziną w strefie organizacji, niezależnie od TZ procesu', () => {
    for (const zone of PROCESS_ZONES) {
      process.env.TZ = zone;
      expect(formatDateTimeCompact('2026-12-14T08:00:00.000Z')).toBe('14.12.2026, 09:00');
      expect(formatDateTimeCompact('2026-12-31T23:30:00.000Z')).toBe('01.01.2027, 00:30');
    }
  });
});

describe('pola datetime-local: czas ścienny w strefie organizacji', () => {
  it('rundka: moment -> pole -> moment jest stabilna w różnych strefach procesu', () => {
    for (const zone of PROCESS_ZONES) {
      process.env.TZ = zone;
      const input = isoToZonedInput('2026-09-20T08:33:00.000Z');
      expect(input).toBe('2026-09-20T10:33');
      expect(zonedInputToIso(input)).toBe('2026-09-20T08:33:00.000Z');
    }
  });

  it('zima (CET) i lato (CEST); inna strefa jawnie', () => {
    expect(zonedInputToIso('2027-01-15T09:33')).toBe('2027-01-15T08:33:00.000Z');
    expect(zonedInputToIso('2026-07-01T12:00')).toBe('2026-07-01T10:00:00.000Z');
    expect(zonedInputToIso('2026-09-20T17:33', 'Asia/Tokyo')).toBe('2026-09-20T08:33:00.000Z');
    expect(zonedInputToIso('2026-09-20T08:33', 'UTC')).toBe('2026-09-20T08:33:00.000Z');
  });

  it('zmiana czasu: dziura wiosenna (02:30 nie istnieje) przesuwa się do przodu, jesienna dwuznaczność daje jeden z dwóch momentów', () => {
    expect(zonedInputToIso('2027-03-28T02:30')).toBe('2027-03-28T01:30:00.000Z'); // 03:30 CEST
    const ambiguous = zonedInputToIso('2026-10-25T02:30') as string;
    expect(['2026-10-25T00:30:00.000Z', '2026-10-25T01:30:00.000Z']).toContain(ambiguous);
    expect(isoToZonedInput(ambiguous)).toBe('2026-10-25T02:30');
  });

  it('niepoprawny tekst => null', () => {
    for (const bad of ['', 'jutro', '2026-09-20', '2026-09-20 10:33', '2026-13-45T25:61', '2026-09-20T10:33:00']) {
      expect(zonedInputToIso(bad)).toBeNull();
    }
  });
});

describe('strażnik: daty formatujemy WYŁĄCZNIE przez lib/datetime.ts', () => {
  const SRC = join(__dirname, '..');
  const FORBIDDEN = /toLocale(Date|Time)?String\(|getTimezoneOffset\(|Intl\.DateTimeFormat|\.getFullYear\(|\.getHours\(|\.getMinutes\(|\.getMonth\(|\.getDate\(|\.getDay\(/;

  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) return entry === 'node_modules' || entry === '.next' ? [] : sources(full);
      return /\.(ts|tsx)$/.test(full) && !/\.test\.tsx?$/.test(full) ? [full] : [];
    });
  }

  it('żaden plik poza lib/datetime.ts nie używa formatowania dat zależnego od strefy procesu', () => {
    const offenders = sources(SRC)
      .filter((file) => relative(SRC, file).split(sep).join('/') !== 'lib/datetime.ts')
      .filter((file) => FORBIDDEN.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file));

    expect(offenders).toEqual([]);
  });
});
