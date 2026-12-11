import { BadRequestException } from '@nestjs/common';
import { ActivityItem, encodeActivityCursor, mergeActivity, olderThan, parseActivityCursor } from './activity';

const at = (iso: string) => new Date(iso);
const item = (type: ActivityItem['type'], id: string, iso: string): ActivityItem => ({
  key: `${type}:${id}`,
  type,
  at: at(iso),
  title: null,
  icon: null,
  thumbnail: null,
  courseId: null,
  xp: null,
});

describe('oś czasu osiągnięć - kursor i scalanie (D-307)', () => {
  it('kursor: zapis i odczyt w obie strony; brak - pierwsza strona', () => {
    const cursor = encodeActivityCursor(item('BADGE', 'abc-1', '2026-12-01T10:00:00.000Z'));
    expect(cursor).toBe('2026-12-01T10:00:00.000Z|BADGE:abc-1');
    expect(parseActivityCursor(cursor)).toEqual({ at: at('2026-12-01T10:00:00.000Z'), key: 'BADGE:abc-1' });
    expect(parseActivityCursor(undefined)).toBeNull();
  });

  it.each(['', 'wczoraj', '2026-12-01|BADGE:x', '2026-12-01T10:00:00.000Z|LEVEL:x', "2026-12-01T10:00:00.000Z|BADGE:x' OR 1=1", '2026-13-45T99:00:00.000Z|BADGE:x', '2026-02-30T10:00:00.000Z|BADGE:x'])(
    'błędny kursor %p - 400',
    (raw) => {
      expect(() => parseActivityCursor(raw)).toThrow(BadRequestException);
    },
  );

  it('warunek „starsze niż kursor”: przy tej samej chwili typ mniejszy - cała chwila, ten sam - id mniejsze, większy - nic', () => {
    const cursor = { at: at('2026-12-01T10:00:00.000Z'), key: 'MODULE_COMPLETED:m5' };
    expect(olderThan('BADGE', 'unlockedAt', cursor)).toEqual({ OR: [{ unlockedAt: { lt: cursor.at } }, { unlockedAt: cursor.at }] });
    expect(olderThan('MODULE_COMPLETED', 'completedAt', cursor)).toEqual({ OR: [{ completedAt: { lt: cursor.at } }, { completedAt: cursor.at, id: { lt: 'm5' } }] });
    expect(olderThan('SIMULATION_REPORTED', 'reportedAt', cursor)).toEqual({ OR: [{ reportedAt: { lt: cursor.at } }] });
    expect(olderThan('BADGE', 'unlockedAt', null)).toEqual({});
  });

  it('scalanie: od najnowszych, remis po kluczu malejąco; kursor tylko gdy jest więcej niż strona', () => {
    const merged = mergeActivity(
      [
        [item('BADGE', 'b1', '2026-12-02T00:00:00.000Z')],
        [item('MODULE_COMPLETED', 'm2', '2026-12-03T00:00:00.000Z'), item('MODULE_COMPLETED', 'm1', '2026-12-02T00:00:00.000Z')],
        [item('SIMULATION_REPORTED', 's1', '2026-12-01T00:00:00.000Z')],
      ],
      3,
    );
    expect(merged.items.map((entry) => entry.key)).toEqual(['MODULE_COMPLETED:m2', 'MODULE_COMPLETED:m1', 'BADGE:b1']);
    expect(merged.nextCursor).toBe('2026-12-02T00:00:00.000Z|BADGE:b1');

    expect(mergeActivity([[item('BADGE', 'b1', '2026-12-02T00:00:00.000Z')]], 3).nextCursor).toBeNull();
  });

  it('stronicowanie przez scalanie i warunek daje każdą pozycję raz (symulacja zapytań do bazy)', () => {
    const sources: ActivityItem[][] = [
      ['b1', 'b2', 'b3'].map((id) => item('BADGE', id, '2026-12-01T10:00:00.000Z')),
      ['m1', 'm2'].map((id) => item('MODULE_COMPLETED', id, '2026-12-01T10:00:00.000Z')),
      ['s1', 's2', 's3', 's4'].map((id, index) => item('SIMULATION_REPORTED', id, index < 2 ? '2026-12-01T10:00:00.000Z' : '2026-11-30T10:00:00.000Z')),
    ];
    const fields = ['unlockedAt', 'completedAt', 'reportedAt'] as const;
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 10; page += 1) {
      const parsed = parseActivityCursor(cursor ?? undefined);
      const pages = sources.map((rows, index) =>
        rows
          .filter((row) => {
            const where = olderThan(row.type, fields[index], parsed) as { OR?: Record<string, unknown>[] };
            if (!where.OR) return true;
            return where.OR.some((condition) => {
              const value = condition[fields[index]];
              const id = condition.id as { lt: string } | undefined;
              const timeOk = value instanceof Date ? row.at.getTime() === value.getTime() : row.at.getTime() < (value as { lt: Date }).lt.getTime();
              return timeOk && (!id || row.key.slice(row.key.indexOf(':') + 1) < id.lt);
            });
          })
          .sort((a, b) => b.at.getTime() - a.at.getTime() || (a.key < b.key ? 1 : -1))
          .slice(0, 3),
      );
      const result = mergeActivity(pages, 2);
      seen.push(...result.items.map((entry) => entry.key));
      cursor = result.nextCursor;
      if (!cursor) break;
    }
    // Każda pozycja raz i w porządku (chwila malejąco, przy remisie klucz malejąco: S > M > B).
    expect(seen).toEqual([
      'SIMULATION_REPORTED:s2',
      'SIMULATION_REPORTED:s1',
      'MODULE_COMPLETED:m2',
      'MODULE_COMPLETED:m1',
      'BADGE:b3',
      'BADGE:b2',
      'BADGE:b1',
      'SIMULATION_REPORTED:s4',
      'SIMULATION_REPORTED:s3',
    ]);
  });
});
