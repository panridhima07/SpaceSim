import { describe, expect, it } from 'vitest';
import { apsisLabel } from './pathLabel';

describe('apsisLabel', () => {
  it('rounds to 1 km below 1,000 km', () => {
    expect(apsisLabel('Ap', 257_400)).toBe('Ap 257 km');
    expect(apsisLabel('Pe', 170_000)).toBe('Pe 170 km');
    expect(apsisLabel('Pe', 0)).toBe('Pe 0 km');
  });
  it('rounds to 10 km below 100,000 km with separators', () => {
    expect(apsisLabel('Ap', 1_234_000)).toBe('Ap 1,230 km');
    expect(apsisLabel('Ap', 35_786_000)).toBe('Ap 35,790 km');
  });
  it('rounds to 100 km above 100,000 km', () => {
    expect(apsisLabel('Ap', 384_400_000)).toBe('Ap 384,400 km');
    expect(apsisLabel('Ap', 123_456_000)).toBe('Ap 123,500 km');
  });
  it('handles bad input without throwing', () => {
    expect(apsisLabel('Ap', NaN)).toBe('Ap --');
    expect(apsisLabel('Pe', -0.2)).toBe('Pe 0 km');
  });
});
