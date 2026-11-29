import { describe, it, expect } from 'vitest';
import { AVATAR_LABELS, AVATAR_PRESETS } from './gamification-types';

describe('AVATAR_LABELS (D-225)', () => {
  it('każdy preset awatara ma polską nazwę i żadna nazwa nie jest bez presetu', () => {
    expect(Object.keys(AVATAR_LABELS).sort()).toEqual(Object.keys(AVATAR_PRESETS).sort());
  });
});
