import { describe, it, expect } from 'vitest';
import { DEFAULT_FAMILY_SETTINGS } from './types';

describe('DEFAULT_FAMILY_SETTINGS', () => {
  it('uses Russian default title and singleton id 1', () => {
    expect(DEFAULT_FAMILY_SETTINGS.id).toBe(1);
    expect(DEFAULT_FAMILY_SETTINGS.familyTitle).toBe('Семейное древо');
    expect(DEFAULT_FAMILY_SETTINGS.rootPersonId).toBeNull();
  });
});
