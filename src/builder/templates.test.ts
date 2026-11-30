import { describe, it, expect } from 'vitest';
import { aftRadiusOf, foreRadiusOf, toRocketModel, type Design } from './design';
import { ROCKET_TEMPLATES, buildTemplate } from './templates';
import { atmosphere } from '../physics/atmosphere';
import { massProps } from '../physics/massprops';
import { aeroProps } from '../physics/aero';
import { analyzeFlight } from '../physics/flaws';
import { createSim } from '../physics/sim';
import { findMotor, thrustAt } from '../ork/motors';
import { buildStageMotors } from '../ork/stageMotors';
import type { FlightEvent, InnerTube, Motor, RocketModel, SimConfig, SimState } from '../types';
import type { Flaw } from '../types';

const CONFIG: SimConfig = {
  railLength: 1,
  railAngle: 0,
  railAzimuth: 0,
  windSpeed: 0,
  windDirection: 0,
  gust: 0,
  launchAltitude: 0,
};

/** Same width test the builder's snap code uses for a joint (0.6 mm radial). */
const RADIUS_TOLERANCE = 0.0006;
const radiiMatch = (a: number, b: number): boolean => Math.abs(a - b) <= RADIUS_TOLERANCE;

interface Flight {
  model: RocketModel;
  events: FlightEvent[];
  log: SimState[];
  flaws: Flaw[];
  apogee: number;
  maxSpeed: number;
  landingSpeed: number;
  cal: number;
}

function mountMotor(model: RocketModel, from: number, count: number): Motor | undefined {
  const mount = model.components
    .slice(from, from + count)
    .find((c): c is InnerTube => c.kind === 'innertube' && c.isMotorMount);
  return mount?.motor ? (findMotor(mount.motor) ?? undefined) : undefined;
}

function fly(design: Design): Flight {
  const model = toRocketModel(design);
  let config: SimConfig = CONFIG;
  let motor: Motor | null;
  if (model.stages && model.stages.length > 1) {
    const motors = model.stages.map((st) => mountMotor(model, st.startComponent, st.componentCount));
    const stageMotors = buildStageMotors(model, motors, 0.2);
    config = { ...CONFIG, stageMotors };
    motor = stageMotors[0].motor;
  } else {
    motor = mountMotor(model, 0, model.components.length) ?? null;
  }
  if (!motor) throw new Error('template has no known motor');

  const sim = createSim(model, motor, config, { atmosphere, massProps, aeroProps, thrust: thrustAt });
  sim.ignite();
  for (let i = 0; i < 90000 && !sim.done; i++) sim.step(0.02);

  const mp = massProps(model, motor, 0);
  const ap = aeroProps(model, 0.1, mp.cgX);
  const cal = (ap.cpX - mp.cgX) / (2 * model.maxRadius);
  const landing = sim.events.find((e) => e.type === 'landing');
  const apogee = sim.events.find((e) => e.type === 'apogee');
  return {
    model,
    events: sim.events,
    log: sim.log,
    flaws: analyzeFlight(sim, model, motor, config),
    apogee: apogee?.altitude ?? 0,
    maxSpeed: sim.log.reduce((m, s) => Math.max(m, s.speed), 0),
    landingSpeed: landing?.speed ?? Infinity,
    cal,
  };
}

// Fly each template once and reuse the result in every test.
const flights = new Map<string, Flight>();
function flightOf(id: string): Flight {
  let f = flights.get(id);
  if (!f) {
    f = fly(buildTemplate(id)!);
    flights.set(id, f);
  }
  return f;
}

/** The design without its unique id, for comparing two builds. */
const withoutId = (d: Design): Omit<Design, 'id'> => {
  const { id: _id, ...rest } = d;
  return rest;
};

describe('builder/templates', () => {
  it('offers several templates with unique kebab-case ids and plain names', () => {
    expect(ROCKET_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    const ids = ROCKET_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of ROCKET_TEMPLATES) {
      expect(t.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(t.name.length).toBeGreaterThan(0);
      expect(t.blurb.length).toBeGreaterThan(10);
      expect(['first', 'next', 'advanced']).toContain(t.level);
    }
  });

  it('returns null for an unknown template', () => {
    expect(buildTemplate('nope')).toBeNull();
  });

  describe.each(ROCKET_TEMPLATES.map((t) => [t.id, t] as const))('%s', (id, template) => {
    it('builds a fresh, equal design every call named after the template', () => {
      const a = template.build();
      const b = template.build();
      expect(a).not.toBe(b);
      expect(a.stack).not.toBe(b.stack);
      expect(a.stack[0]).not.toBe(b.stack[0]);
      expect(a.stack[0].part).not.toBe(b.stack[0].part);
      expect(withoutId(a)).toEqual(withoutId(b));
      expect(a.name).toBe(template.name);
      expect(buildTemplate(id)!.name).toBe(template.name);
    });

    it('has matching widths at every joint and converts to a rocket model', () => {
      const design = template.build();
      for (let i = 1; i < design.stack.length; i++) {
        const fore = aftRadiusOf(design.stack[i - 1].part);
        const aft = foreRadiusOf(design.stack[i].part);
        expect(radiiMatch(fore, aft)).toBe(true);
      }
      const model = toRocketModel(design);
      expect(model.components.length).toBeGreaterThan(3);
      expect(model.length).toBeGreaterThan(0);
    });

    it('flies well: climbs, lands under a recovery device, no critical flaw', () => {
      const f = flightOf(id);
      expect(f.apogee).toBeGreaterThan(30);
      expect(f.events.some((e) => e.type === 'chuteDeploy')).toBe(true);
      expect(f.events.some((e) => e.type === 'landing')).toBe(true);
      expect(f.landingSpeed).toBeLessThan(8);
      expect(f.flaws.filter((x) => x.severity === 'critical')).toEqual([]);
    });

    it('is stable at liftoff, inside the range the flaw report accepts', () => {
      const f = flightOf(id);
      expect(f.cal).toBeGreaterThanOrEqual(1.5);
      expect(f.cal).toBeLessThanOrEqual(3);
    });
  });

  it('two-stage template separates and ignites its second stage', () => {
    const t = ROCKET_TEMPLATES.find((x) => x.id === 'two-stage');
    expect(t).toBeDefined();
    const f = flightOf('two-stage');
    expect(f.model.stageCount).toBe(2);
    const types = f.events.map((e) => e.type);
    expect(types).toContain('stage separation');
    expect(types).toContain('stage ignition');
    expect(types).toContain('apogee');
  });

  it.runIf(process.env.TEMPLATE_TABLE === '1')('prints the flight table', () => {
    const rows = ROCKET_TEMPLATES.map((t) => {
      const f = flightOf(t.id);
      return {
        id: t.id,
        apogee: +f.apogee.toFixed(1),
        maxSpeed: +f.maxSpeed.toFixed(1),
        landing: +f.landingSpeed.toFixed(2),
        cal: +f.cal.toFixed(2),
        tApogee: +(f.events.find((e) => e.type === 'apogee')?.t ?? 0).toFixed(1),
        tBurnout: +(f.events.find((e) => e.type === 'burnout')?.t ?? 0).toFixed(1),
        chute: `${(f.events.find((e) => e.type === 'chuteDeploy')?.t ?? 0).toFixed(1)}s@${(f.events.find((e) => e.type === 'chuteDeploy')?.speed ?? 0).toFixed(0)}`,
        flaws: f.flaws.map((x) => `${x.severity}:${x.id}`).join(' '),
      };
    });
    console.table(rows);
  });
});
