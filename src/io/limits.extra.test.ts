import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, SizeLimitError, assertFileSize, cleanCatalog, inflateCapped, isFiniteNum } from './limits';

const Compression = (globalThis as unknown as {
  CompressionStream: new (f: string) => TransformStream<Uint8Array, Uint8Array>;
}).CompressionStream;

async function collect(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}

async function compress(bytes: Uint8Array, format: 'gzip' | 'deflate-raw'): Promise<Uint8Array> {
  const piped = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new Compression(format));
  return collect(piped as unknown as ReadableStream<Uint8Array>);
}

describe('assertFileSize', () => {
  it('accepts zero bytes and a size exactly at MAX_FILE_BYTES', () => {
    expect(() => assertFileSize(0)).not.toThrow();
    expect(() => assertFileSize(MAX_FILE_BYTES)).not.toThrow();
  });

  it('rejects one byte over the limit', () => {
    expect(() => assertFileSize(MAX_FILE_BYTES + 1)).toThrow(Error);
  });

  it('uses the 20 MB message for an oversize file', () => {
    expect(MAX_FILE_BYTES).toBe(20 * 1024 * 1024);
    expect(() => assertFileSize(MAX_FILE_BYTES + 1)).toThrow(
      'This file is too large to import (the limit is 20 MB).',
    );
  });
});

describe('isFiniteNum', () => {
  it('accepts finite numbers, including zero and negatives', () => {
    expect(isFiniteNum(0)).toBe(true);
    expect(isFiniteNum(-1.5)).toBe(true);
    expect(isFiniteNum(1e300)).toBe(true);
  });

  it('rejects NaN, Infinity, numeric strings and every non-number', () => {
    expect(isFiniteNum(NaN)).toBe(false);
    expect(isFiniteNum(Infinity)).toBe(false);
    expect(isFiniteNum(-Infinity)).toBe(false);
    expect(isFiniteNum('5')).toBe(false);
    expect(isFiniteNum(null)).toBe(false);
    expect(isFiniteNum(undefined)).toBe(false);
    expect(isFiniteNum({})).toBe(false);
  });
});

describe('cleanCatalog', () => {
  it('trims whitespace from both fields and keeps a non-empty type', () => {
    expect(cleanCatalog({ manufacturer: '  Estes ', partNo: ' 2051 ', type: ' motor ' })).toEqual({
      manufacturer: 'Estes',
      partNo: '2051',
      type: 'motor',
    });
  });

  it('strips C0, DEL and C1 control characters before trimming', () => {
    const out = cleanCatalog({ manufacturer: 'Es\u0007tes\u0000\u007F\u009F', partNo: 'A\tB' });
    expect(out).toEqual({ manufacturer: 'Estes', partNo: 'AB' });
  });

  it('caps each string at 80 characters', () => {
    const out = cleanCatalog({ manufacturer: 'x'.repeat(100), partNo: 'y'.repeat(80) });
    expect(out?.manufacturer.length).toBe(80);
    expect(out?.partNo.length).toBe(80);
  });

  it('returns undefined for null, undefined, strings and numbers', () => {
    expect(cleanCatalog(null)).toBeUndefined();
    expect(cleanCatalog(undefined)).toBeUndefined();
    expect(cleanCatalog('Estes 2051')).toBeUndefined();
    expect(cleanCatalog(5)).toBeUndefined();
  });

  it('returns undefined for arrays and for objects whose manufacturer and partNo are both missing or blank', () => {
    expect(cleanCatalog(['Estes', '2051'])).toBeUndefined();
    expect(cleanCatalog({})).toBeUndefined();
    expect(cleanCatalog({ manufacturer: '', partNo: '   ', type: 'motor' })).toBeUndefined();
    // One of the two is enough: the other comes back as an empty string.
    expect(cleanCatalog({ manufacturer: 'Estes' })).toEqual({ manufacturer: 'Estes', partNo: '' });
  });

  it('omits type when it is missing or blank after cleaning', () => {
    const out = cleanCatalog({ manufacturer: 'A', partNo: 'B', type: '  \u0001 ' });
    expect(out).toEqual({ manufacturer: 'A', partNo: 'B' });
    expect(out).not.toHaveProperty('type');
  });

  it('returns a fresh plain object, but accepts inherited manufacturer and partNo (no own-property check)', () => {
    // Pins the current behaviour: the code reads r.manufacturer and r.partNo through the prototype
    // chain. JSON-parsed input cannot carry inherited fields, so this is not reachable from files.
    const polluted = Object.create({ manufacturer: 'X', partNo: 'Y' }) as Record<string, unknown>;
    const out = cleanCatalog(polluted);
    expect(out).toEqual({ manufacturer: 'X', partNo: 'Y' });
    expect(out).not.toBe(polluted);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
  });
});

describe('inflateCapped', () => {
  it('round-trips gzip data within the cap', async () => {
    const payload = new TextEncoder().encode('hello rocket '.repeat(50));
    const gz = await compress(payload, 'gzip');
    const out = await inflateCapped(gz, 'gzip', 1e6);
    expect(out).toBeDefined();
    expect(new TextDecoder().decode(out as Uint8Array)).toBe(new TextDecoder().decode(payload));
  });

  it('round-trips deflate-raw data, and accepts output exactly at the cap', async () => {
    const payload = new TextEncoder().encode('thrust curve line\n'.repeat(20));
    const raw = await compress(payload, 'deflate-raw');
    const out = await inflateCapped(raw, 'deflate-raw', payload.byteLength);
    expect(out?.byteLength).toBe(payload.byteLength);
  });

  it('throws SizeLimitError when the output would exceed the cap', async () => {
    const payload = new TextEncoder().encode('x'.repeat(600));
    const gz = await compress(payload, 'gzip');
    await expect(inflateCapped(gz, 'gzip', 100)).rejects.toBeInstanceOf(SizeLimitError);
    await expect(inflateCapped(gz, 'gzip', 100)).rejects.toThrow('Decompressed data is too large.');
  });

  it('rethrows corrupt input as a non-size error', async () => {
    const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const err = await inflateCapped(junk, 'gzip', 1e6).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(err).toBeDefined();
    expect(err).not.toBeInstanceOf(SizeLimitError);
  });
});
