import { describe, expect, it } from 'vitest';
import { parseOrkXml } from './parser';
import type { FinSet, InnerTube, Parachute } from '../types';

const DEG = Math.PI / 180;

/** A one-stage rocket whose sustainer body tube holds the given sub-components. */
const rocket = (subs: string): string =>
  '<?xml version="1.0" encoding="UTF-8"?><openrocket version="1.9"><rocket><name>T</name><subcomponents>' +
  '<stage><name>S</name><subcomponents><bodytube><name>B</name><length>0.5</length><radius>0.025</radius>' +
  `<thickness>0.001</thickness><subcomponents>${subs}</subcomponents></bodytube></subcomponents></stage>` +
  '</subcomponents></rocket></openrocket>';

const fin = (cant: string): string =>
  '<trapezoidfinset><name>F</name><fincount>3</fincount><rootchord>0.08</rootchord><tipchord>0.04</tipchord>' +
  `<sweeplength>0.03</sweeplength><height>0.05</height><thickness>0.003</thickness><cant>${cant}</cant>` +
  '<position type="bottom">0</position></trapezoidfinset>';

const innertube = (delay: string): string =>
  '<innertube><name>I</name><length>0.2</length><outerradius>0.01</outerradius><thickness>0.001</thickness>' +
  '<motormount><overhang>0</overhang><motor><manufacturer>M</manufacturer><designation>D</designation>' +
  `<diameter>0.024</diameter><length>0.07</length><delay>${delay}</delay></motor></motormount></innertube>`;

const chute = (cd: string, deployAltitude: string, deployDelay: string): string =>
  '<parachute><name>P</name><packedlength>0.02</packedlength><diameter>0.3</diameter>' +
  `<cd>${cd}</cd><deployevent>altitude</deployevent><deployaltitude>${deployAltitude}</deployaltitude>` +
  `<deploydelay>${deployDelay}</deploydelay></parachute>`;

const streamer = (): string =>
  '<streamer><name>R</name><packedlength>0.02</packedlength><striplength>0.5</striplength>' +
  '<stripwidth>0.03</stripwidth><cd>0.6</cd><deployevent>ejection</deployevent></streamer>';

describe('fin cant clamp', () => {
  it('clamps a cant beyond 180 degrees to PI', () => {
    const model = parseOrkXml(rocket(fin('999')));
    const f = model.components.find((c) => c.kind === 'finset') as FinSet;
    expect(Math.abs(f.cant)).toBeLessThanOrEqual(Math.PI);
    expect(f.cant).toBeCloseTo(Math.PI, 9);
  });

  it('keeps a small cant as degrees converted to radians', () => {
    const model = parseOrkXml(rocket(fin('5')));
    const f = model.components.find((c) => c.kind === 'finset') as FinSet;
    expect(f.cant).toBeCloseTo(5 * DEG, 9);
  });
});

describe('motor ejection delay clamp', () => {
  const delayOf = (d: string): number => {
    const model = parseOrkXml(rocket(innertube(d)));
    const tube = model.components.find((c) => c.kind === 'innertube') as InnerTube;
    return tube.motor!.delay;
  };

  it('clamps a negative delay to 0', () => {
    expect(delayOf('-5')).toBe(0);
  });

  it('keeps "none" as NaN (plugged)', () => {
    expect(Number.isNaN(delayOf('none'))).toBe(true);
  });

  it('keeps a valid delay unchanged', () => {
    expect(delayOf('7')).toBe(7);
  });
});

describe('parachute deploy and drag clamps', () => {
  const chuteOf = (xml: string): Parachute => {
    const model = parseOrkXml(rocket(xml));
    return model.components.find((c) => c.kind === 'parachute') as Parachute;
  };

  it('clamps negative deploy altitude and delay to 0', () => {
    const p = chuteOf(chute('0.8', '-100', '-3'));
    expect(p.deployAltitude).toBe(0);
    expect(p.deployDelay).toBe(0);
  });

  it('clamps a drag coefficient above 10 to 10', () => {
    expect(chuteOf(chute('50', '100', '3')).cd).toBe(10);
  });

  it('keeps valid parachute values unchanged', () => {
    const p = chuteOf(chute('0.8', '100', '3'));
    expect(p.cd).toBe(0.8);
    expect(p.deployAltitude).toBe(100);
    expect(p.deployDelay).toBe(3);
  });
});

describe('streamer warning', () => {
  it('warns about the streamer and still produces one parachute-kind component', () => {
    const model = parseOrkXml(rocket(streamer()));
    const warned = model.warnings.filter((w) => w.includes('streamer'));
    expect(warned).toHaveLength(1);
    expect(model.components.filter((c) => c.kind === 'parachute')).toHaveLength(1);
  });
});

describe('side-stack shoulder warning', () => {
  const pod = (shoulder: string): string =>
    '<podset><name>Pod</name><instancecount>2</instancecount><radiusoffset method="surface">0</radiusoffset>' +
    '<subcomponents><nosecone><name>PN</name><length>0.05</length><aftradius>0.01</aftradius>' +
    `${shoulder}</nosecone><bodytube><name>PB</name><length>0.1</length><radius>0.01</radius></bodytube>` +
    '</subcomponents></podset>';

  it('warns once per side body that has a shoulder', () => {
    const model = parseOrkXml(rocket(pod(
      '<aftshoulderlength>0.01</aftshoulderlength><aftshoulderradius>0.008</aftshoulderradius>',
    )));
    expect(model.warnings.filter((w) => w === 'Shoulders inside "Pod" are not modelled; their mass is left out.')).toHaveLength(1);
  });

  it('does not warn when the side-body nose has no shoulder', () => {
    const model = parseOrkXml(rocket(pod('')));
    expect(model.warnings.some((w) => w.startsWith('Shoulders inside'))).toBe(false);
  });
});
