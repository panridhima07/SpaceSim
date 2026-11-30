import { describe, expect, it } from 'vitest';
import { parseOrkXml } from './parser';
import { exportOrkXml } from '../builder/orkExport';
import { fromRocketModel, toRocketModel } from '../builder/design';
import { sanitizeDesignObject } from '../io/limits';
import type { BodyTube, RocketModel } from '../types';

const doc = (preset: string): string =>
  '<?xml version="1.0" encoding="UTF-8"?><openrocket version="1.9"><rocket><name>T</name><subcomponents>' +
  '<stage><name>S</name><subcomponents><bodytube><name>B</name>' + preset +
  '<length>0.5</length><radius>0.025</radius><thickness>0.001</thickness></bodytube></subcomponents></stage>' +
  '</subcomponents></rocket></openrocket>';

const tubeOf = (m: RocketModel): BodyTube => m.components.find((c) => c.kind === 'bodytube') as BodyTube;

const PRESET = '<preset type="BODY_TUBE" manufacturer="Estes" partno="BT-50" digest="abc"/>';

describe('catalogue preset import', () => {
  it('reads manufacturer, part number and type from a body tube preset', () => {
    expect(tubeOf(parseOrkXml(doc(PRESET))).catalog).toEqual({
      manufacturer: 'Estes', partNo: 'BT-50', type: 'BODY_TUBE',
    });
  });

  it('falls back to child elements of the same names', () => {
    const m = parseOrkXml(doc('<preset><manufacturer>Estes</manufacturer><partno>BT-60</partno></preset>'));
    expect(tubeOf(m).catalog).toEqual({ manufacturer: 'Estes', partNo: 'BT-60' });
  });

  it('has no catalog key without a preset', () => {
    expect('catalog' in tubeOf(parseOrkXml(doc('')))).toBe(false);
  });

  it('cleans control characters and caps length at 80', () => {
    const long = 'x'.repeat(200);
    const m = parseOrkXml(doc(`<preset manufacturer="Es&#x1;tes" partno="${long}" type="BODY_TUBE"/>`));
    const c = tubeOf(m).catalog!;
    expect(c.manufacturer).toBe('Estes');
    expect(c.partNo).toHaveLength(80);
  });

  it('gives no field when manufacturer and part number are both empty', () => {
    const m = parseOrkXml(doc('<preset type="BODY_TUBE" manufacturer=" " partno=""/>'));
    expect('catalog' in tubeOf(m)).toBe(false);
  });

  it('survives fromRocketModel then toRocketModel', () => {
    const back = toRocketModel(fromRocketModel(parseOrkXml(doc(PRESET))));
    expect(tubeOf(back).catalog).toEqual({ manufacturer: 'Estes', partNo: 'BT-50', type: 'BODY_TUBE' });
  });

  it('survives the sanitizer round trip and drops a malformed value without throwing', () => {
    const design = fromRocketModel(parseOrkXml(doc(PRESET)));
    const json = JSON.parse(JSON.stringify(design)) as Record<string, unknown>;
    const clean = sanitizeDesignObject(json, 'x', []);
    const part = clean.stack.find((n) => n.part.kind === 'bodytube')!.part as BodyTube;
    expect(part.catalog).toEqual({ manufacturer: 'Estes', partNo: 'BT-50', type: 'BODY_TUBE' });

    for (const bad of ['nope', 5, { manufacturer: 3, partNo: {} }, [], null]) {
      const j = JSON.parse(JSON.stringify(design)) as { stack: { part: Record<string, unknown> }[] };
      for (const n of j.stack) n.part.catalog = bad;
      const out = sanitizeDesignObject(j as unknown as Record<string, unknown>, 'x', []);
      for (const n of out.stack) expect('catalog' in n.part).toBe(false);
    }
  });

  it('exports an escaped <preset> after the name and re-imports the same catalog', () => {
    const model = parseOrkXml(doc(PRESET));
    tubeOf(model).catalog = { manufacturer: 'A&B "Co"', partNo: '<1>', type: 'BODY_TUBE' };
    const xml = exportOrkXml(model);
    expect(xml).toContain('<name>B</name><preset type="BODY_TUBE" manufacturer="A&amp;B &quot;Co&quot;" partno="&lt;1&gt;"/>');
    expect(xml).not.toContain('digest');
    expect(tubeOf(parseOrkXml(xml)).catalog).toEqual({ manufacturer: 'A&B "Co"', partNo: '<1>', type: 'BODY_TUBE' });
  });

  it('derives the type from the kind when none is stored', () => {
    const model = parseOrkXml(doc(PRESET));
    tubeOf(model).catalog = { manufacturer: 'Estes', partNo: 'BT-50' };
    expect(exportOrkXml(model)).toContain('<preset type="BODY_TUBE" manufacturer="Estes" partno="BT-50"/>');
  });

  it('does not write a preset for a stored type outside the OpenRocket enum', () => {
    const model = parseOrkXml(doc(PRESET));
    tubeOf(model).catalog = { manufacturer: 'Estes', partNo: 'BT-50', type: 'WIDGET' };
    // A body tube still has an unambiguous kind-derived type, so it falls back to that.
    expect(exportOrkXml(model)).toContain('<preset type="BODY_TUBE" manufacturer="Estes" partno="BT-50"/>');
    expect(exportOrkXml(model)).not.toContain('WIDGET');
  });

  it('upper-cases a valid stored type and round-trips it', () => {
    const model = parseOrkXml(doc(PRESET));
    tubeOf(model).catalog = { manufacturer: 'Estes', partNo: 'BT-50', type: 'tube_coupler' };
    const xml = exportOrkXml(model);
    expect(xml).toContain('<preset type="TUBE_COUPLER" manufacturer="Estes" partno="BT-50"/>');
    expect(tubeOf(parseOrkXml(xml)).catalog).toEqual({ manufacturer: 'Estes', partNo: 'BT-50', type: 'TUBE_COUPLER' });
  });

  it('writes no preset for a mass component with a catalog and no stored type', () => {
    const model = parseOrkXml(doc(PRESET));
    model.components.push({
      kind: 'mass', name: 'Ballast', x: 0.1, length: 0.02, density: 1000, mass: 0.01, radius: 0.01,
      catalog: { manufacturer: 'Acme', partNo: 'W-1' },
    } as unknown as RocketModel['components'][number]);
    const xml = exportOrkXml(model);
    expect(xml).toContain('Ballast');
    expect(xml).not.toContain('partno="W-1"');
    expect(xml).not.toContain('type=""');
    expect(xml).not.toContain('STREAMER');
  });
});
