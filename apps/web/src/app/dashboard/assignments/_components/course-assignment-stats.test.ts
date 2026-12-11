import { describe, expect, it } from 'vitest';
import { completionPercent } from './course-assignment-stats';

describe('procent ukończenia kursu (D-262, D-303)', () => {
  it('zaokrąglony; bez przypisań - null (nie 0%, żeby nie udawać wyniku)', () => {
    expect(completionPercent({ assigned: 48, completed: 40 })).toBe(83);
    expect(completionPercent({ assigned: 3, completed: 3 })).toBe(100);
    expect(completionPercent({ assigned: 0, completed: 0 })).toBeNull();
  });

  it('ukończonych więcej niż przypisanych (np. wyścig liczników) - najwyżej 100%', () => {
    expect(completionPercent({ assigned: 3, completed: 5 })).toBe(100);
  });
});
