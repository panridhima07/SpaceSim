import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bestStars, recordStars, clearProgress } from './progressStore';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    removeItem: (k: string) => { m.delete(k); },
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
  };
}

describe('progressStore', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('reads 0 when nothing is saved', () => {
    expect(bestStars('lvm3-m4')).toBe(0);
  });

  it('records a new best and keeps the higher value', () => {
    expect(recordStars('a', 2)).toBe(true);
    expect(bestStars('a')).toBe(2);
    expect(recordStars('a', 1)).toBe(false);
    expect(recordStars('a', 2)).toBe(false);
    expect(bestStars('a')).toBe(2);
    expect(recordStars('a', 3)).toBe(true);
    expect(bestStars('a')).toBe(3);
  });

  it('keeps missions separate and persists as one JSON object', () => {
    recordStars('a', 1);
    recordStars('b', 3);
    expect(bestStars('a')).toBe(1);
    expect(bestStars('b')).toBe(3);
    expect(JSON.parse(localStorage.getItem('astra.missionStars')!)).toEqual({ a: 1, b: 3 });
  });

  it('a zero rating is never a new best', () => {
    expect(recordStars('a', 0)).toBe(false);
    expect(bestStars('a')).toBe(0);
  });

  it('clamps stored values to 0..3', () => {
    localStorage.setItem('astra.missionStars', JSON.stringify({ a: 9, b: -4, c: 'x', d: 1.8 }));
    expect(bestStars('a')).toBe(3);
    expect(bestStars('b')).toBe(0);
    expect(bestStars('c')).toBe(0);
    expect(bestStars('d')).toBe(1);
  });

  it('reads corrupt data as 0 and recovers on the next write', () => {
    localStorage.setItem('astra.missionStars', '{not json');
    expect(bestStars('a')).toBe(0);
    expect(recordStars('a', 1)).toBe(true);
    expect(bestStars('a')).toBe(1);
    localStorage.setItem('astra.missionStars', '[1,2]');
    expect(bestStars('a')).toBe(0);
  });

  it('does not treat prototype keys as saved stars', () => {
    expect(bestStars('constructor')).toBe(0);
    expect(bestStars('__proto__')).toBe(0);
  });

  it('clearProgress forgets everything', () => {
    recordStars('a', 2);
    clearProgress();
    expect(bestStars('a')).toBe(0);
  });

  it('never throws when storage throws', () => {
    const boom = (): never => { throw new Error('denied'); };
    vi.stubGlobal('localStorage', { getItem: boom, setItem: boom, removeItem: boom });
    expect(bestStars('a')).toBe(0);
    expect(recordStars('a', 3)).toBe(false);
    expect(() => clearProgress()).not.toThrow();
  });

  it('never throws when storage is missing', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(bestStars('a')).toBe(0);
    expect(recordStars('a', 2)).toBe(false);
    expect(() => clearProgress()).not.toThrow();
  });
});
