import { describe, expect, it } from 'vitest';
import { policyUrl } from './links';

describe('policyUrl', () => {
  it('is relative on the website', () => {
    expect(policyUrl('privacy', false)).toBe('./privacy.html');
    expect(policyUrl('support', false, 'delete-account')).toBe('./support.html#delete-account');
  });
  it('points at the live site inside the app', () => {
    expect(policyUrl('terms', true)).toMatch(/^https:\/\/.+\/terms\.html$/);
  });
});
