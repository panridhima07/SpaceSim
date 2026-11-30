import { describe, expect, it } from 'vitest';
import { dispatchBack, onBack, setBackFallback } from './native';

describe('Back-button registry', () => {
  it('asks the newest handler first and stops at the first that consumes the press', () => {
    const calls: string[] = [];
    const offA = onBack(() => (calls.push('a'), true));
    const offB = onBack(() => (calls.push('b'), true));
    expect(dispatchBack()).toBe(true);
    expect(calls).toEqual(['b']);
    offB();
    offA();
  });

  it('falls through handlers that return false and reports no consumer', () => {
    const calls: string[] = [];
    const offA = onBack(() => (calls.push('a'), false));
    const offB = onBack(() => (calls.push('b'), false));
    expect(dispatchBack()).toBe(false);
    expect(calls).toEqual(['b', 'a']);
    offA();
    offB();
  });

  it('stops calling a handler once it is unregistered', () => {
    const calls: string[] = [];
    const offA = onBack(() => (calls.push('a'), true));
    const offB = onBack(() => (calls.push('b'), true));
    offB();
    expect(dispatchBack()).toBe(true);
    expect(calls).toEqual(['a']);
    offA();
    expect(dispatchBack()).toBe(false);
  });
});

describe('Back fallback', () => {
  it('is asked only after every handler declined, and its answer is returned', () => {
    const order: string[] = [];
    const off = onBack(() => { order.push('handler'); return false; });
    setBackFallback(() => { order.push('fallback'); return true; });
    expect(dispatchBack()).toBe(true);
    expect(order).toEqual(['handler', 'fallback']);
    setBackFallback(() => false);
    expect(dispatchBack()).toBe(false);
    const offTop = onBack(() => true);
    setBackFallback(() => { throw new Error('must not be asked'); });
    expect(dispatchBack()).toBe(true);
    offTop();
    off();
    setBackFallback(null);
    expect(dispatchBack()).toBe(false);
  });
});
