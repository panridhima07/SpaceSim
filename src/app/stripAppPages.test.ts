import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error plain .mjs script without type declarations
import { stripAppPages } from '../../scripts/strip-app-pages.mjs';

describe('stripAppPages', () => {
  it('removes only admin/presentation files and is idempotent', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'strip-'));
    try {
      fs.mkdirSync(path.join(dir, 'assets'));
      const files = [
        'admin.html',
        'presentation.html',
        'index.html',
        'assets/admin-abc.js',
        'assets/index-abc.js',
      ];
      for (const f of files) fs.writeFileSync(path.join(dir, f), 'x');

      const removed: string[] = stripAppPages(dir);
      const rel = removed.map((f) => path.relative(dir, f).split(path.sep).join('/')).sort();
      expect(rel).toEqual(['admin.html', 'assets/admin-abc.js', 'presentation.html']);
      expect(fs.existsSync(path.join(dir, 'index.html'))).toBe(true);
      expect(fs.existsSync(path.join(dir, 'assets/index-abc.js'))).toBe(true);
      expect(fs.existsSync(path.join(dir, 'admin.html'))).toBe(false);

      expect(stripAppPages(dir)).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('removes presentation-only chunks, slide images and their OTA hash entries', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'strip-'));
    try {
      fs.mkdirSync(path.join(dir, 'assets'));
      const w = (f: string, c = 'x') => fs.writeFileSync(path.join(dir, f), c);
      w('index.html', '<script src="/assets/index-a.js"></script><script src="/assets/shared-s.js"></script>');
      w('presentation.html', '<script src="/assets/pres-p.js"></script><script src="/assets/shared-s.js"></script>');
      for (const f of ['assets/index-a.js', 'assets/shared-s.js', 'assets/pres-p.js', 'assets/presentation-z.js',
        'assets/slide1_space_panel-1.jpg', 'slide1_space_panel2.jpg']) w(f);
      const hashes = { 'index.html': 'h1', 'presentation.html': 'h2', 'assets/pres-p.js': 'h3', 'assets/shared-s.js': 'h4' };
      w('ota-builtin-hashes.json', JSON.stringify(hashes));

      const removed: string[] = stripAppPages(dir);
      const rel = removed.map((f) => path.relative(dir, f).split(path.sep).join('/')).sort();
      expect(rel).toEqual([
        'assets/pres-p.js', 'assets/presentation-z.js', 'assets/slide1_space_panel-1.jpg',
        'presentation.html', 'slide1_space_panel2.jpg',
      ]);
      expect(fs.existsSync(path.join(dir, 'assets/shared-s.js'))).toBe(true);
      const left = JSON.parse(fs.readFileSync(path.join(dir, 'ota-builtin-hashes.json'), 'utf8'));
      expect(left).toEqual({ 'index.html': 'h1', 'assets/shared-s.js': 'h4' });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps a presentation chunk the app still imports dynamically', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'strip-'));
    try {
      fs.mkdirSync(path.join(dir, 'assets'));
      const w = (f: string, c = 'x') => fs.writeFileSync(path.join(dir, f), c);
      w('index.html', '<script src="/assets/index-a.js"></script>');
      w('assets/index-a.js', 'import("./lazy-l.js")');
      w('presentation.html', '<script src="/assets/pres-p.js"></script><script src="/assets/lazy-l.js"></script>');
      w('assets/pres-p.js');
      w('assets/lazy-l.js');
      w('ota-builtin-hashes.json', '{not json');

      const removed: string[] = stripAppPages(dir);
      const rel = removed.map((f) => path.relative(dir, f).split(path.sep).join('/')).sort();
      expect(rel).toEqual(['assets/pres-p.js', 'presentation.html']);
      expect(fs.existsSync(path.join(dir, 'assets/lazy-l.js'))).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
