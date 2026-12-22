import { describe, expect, it } from 'vitest';
import { sampleData } from '../test/fixtures';
import { ashNotifyPlan, ashState, DEFAULT_ASH_NOTIFY_PCT, DEFAULT_ASH_PCT, pelletAshPct } from './ash';
import { hopperModel } from './hopperModel';
import { boilerSpec } from './boiler';
import type { AppData, PelletRecord, PlugReading } from './types';

const t = (day: number, h = 0, m = 0) => new Date(2026, 10, day, h, m).getTime();
const iso = (day: number) => `2026-11-${String(day).padStart(2, '0')}`;

/** Enchufe midiendo cada 15 min; el quemador funciona de 6 a 9 y de 18 a 21 (6 h al día). */
function plug(fromDay: number, toDay: number): PlugReading[] {
  const out: PlugReading[] = [];
  for (let x = t(fromDay); x < t(toDay, 23, 59); x += 15 * 60_000) {
    const h = new Date(x).getHours();
    out.push({ at: new Date(x).toISOString(), watts: (h >= 6 && h < 9) || (h >= 18 && h < 21) ? 120 : 4 });
  }
  return out;
}

let n = 0;
const rec = (r: Record<string, unknown>, at: number) => ({ notes: '', ...r, id: `a${++n}`, createdAt: at }) as unknown as PelletRecord;
const level = (day: number, h: number, percent: number) => rec({ kind: 'level', date: iso(day), percent, approximate: false }, t(day, h));
const ash = (day: number, h: number) => rec({ kind: 'ash', date: iso(day) }, t(day, h));
const refill = (day: number, h: number, bags: number) => rec({ kind: 'refill', date: iso(day), bags, kg: null }, t(day, h));

/** Tolva de 240 kg con enchufe a 3 kg por hora de quemador: 18 kg al día. */
function base(): AppData {
  const d = sampleData();
  return {
    ...d,
    settings: { ...d.settings, hopperCapacityKg: 240, bagWeightKg: 15, climate: { ...d.settings.climate, plugId: 'p', plugThresholdW: 30, kgPerBurnerHour: 3 } },
    records: d.records.filter((r) => r.kind !== 'level' && r.kind !== 'consumption' && r.kind !== 'refill'),
    climate: { ...d.climate, plug: plug(1, 12) },
  };
}

describe('cenicero', () => {
  it('sin vaciado registrado no cuenta nada, pero dice con cuánto pellet se llena', () => {
    const s = ashState(base(), t(5, 12));
    expect(s.emptied).toBeNull();
    expect(s.fill).toBeNull();
    expect(s.alertKg).toBe(1000);
    // 1000 kg de pellet al 0,5 % = 5 kg de ceniza.
    expect(s.capacityAshKg).toBeCloseTo(5, 5);
  });

  it('cuenta el pellet quemado desde el vaciado con la tolva', () => {
    const d = base();
    d.records.push(level(2, 0, 80), ash(2, 0), level(2, 1, 80));
    // Del día 2 a las 0:00 al día 4 a las 0:00: dos días × 6 h × 3 kg/h = 36 kg.
    const s = ashState(d, t(4, 0));
    expect(s.method).toBe('tolva');
    expect(s.burnedKg).toBeCloseTo(36, 0);
    expect(s.fill).toBeCloseTo(0.036, 2);
    expect(s.ashKg).toBeCloseTo(0.18, 2);
    expect(s.dailyKg).toBeCloseTo(18, 0);
    // Quedan 964 kg a 18 kg/día: unos 53,5 días.
    expect((s.fullAt! - t(4, 0)) / 86_400_000).toBeCloseTo(964 / 18, 0);
  });

  it('suma lo quemado aunque se recargue la tolva por medio', () => {
    const d = base();
    d.records.push(level(2, 0, 50), ash(2, 0), refill(3, 0, 4));
    const s = ashState(d, t(5, 0));
    // Tres días × 18 kg = 54 kg, con 60 kg recargados por medio.
    expect(s.burnedKg).toBeCloseTo(54, 0);
  });

  it('respeta los kg del aviso de la caldera y avisa al pasar del 100 %', () => {
    const d = base();
    d.settings.ashAlertKg = 750;
    d.records.push(level(1, 0, 100), ash(1, 0), refill(5, 0, 10), refill(9, 0, 10));
    const s = ashState(d, t(12, 0));
    expect(s.alertKg).toBe(750);
    expect(s.burnedKg).toBeGreaterThan(0);
    expect(s.fill).toBeCloseTo(s.burnedKg! / 750, 5);
  });

  it('sin tolva ni consumo usa el pellet echado en las recargas', () => {
    const d = base();
    d.settings.hopperCapacityKg = null;
    d.climate.plug = [];
    d.records.push(ash(2, 0), refill(3, 9, 4));
    const s = ashState(d, t(4, 0));
    expect(s.method).toBe('recargas');
    expect(s.burnedKg).toBe(60);
  });

  it('usa el % de cenizas de la ficha de la marca comprada', () => {
    const d = base();
    expect(pelletAshPct(d).pct).toBe(DEFAULT_ASH_PCT);
    d.market.push({
      id: 'm1',
      name: 'Saco 15 kg',
      brand: 'huella verde',
      store: 'Tienda',
      url: '',
      bagWeightKg: 15,
      quality: { certification: 'enplus-a1', ashPct: 0.3, moisturePct: null, ncvKwhKg: null, durabilityPct: null, diameterMm: 6 },
      prices: [],
      lastCheck: null,
      notes: '',
      createdAt: 0,
    });
    expect(pelletAshPct(d)).toEqual({ pct: 0.3, brand: 'huella verde' });
  });
});

describe('caldera DX 18', () => {
  it('reconoce la potencia en el nombre y usa sus 750 kg de fábrica', () => {
    const d = base();
    d.settings.boilerModel = 'Domusa Bioclass iC DX 18';
    expect(ashState(d, t(5, 0)).alertKg).toBe(750);
    expect(boilerSpec(d.settings)?.nominalKgPerHour).toBeCloseTo(3.58, 2);
    // Lo fijado a mano manda sobre el valor de fábrica.
    d.settings.ashAlertKg = 900;
    expect(ashState(d, t(5, 0)).alertKg).toBe(900);
  });

  it('sin potencia en el nombre se queda en 1000 kg', () => {
    expect(boilerSpec({ boilerModel: 'Domusa Bioclass IC DX' })).toBeNull();
    expect(boilerSpec({ boilerModel: 'Domusa BioClass iC DX25' })?.ashAlertKg).toBe(1000);
  });
});

describe('notificación del cenicero', () => {
  const plan = (d: AppData, now: number, pct: number) => ashNotifyPlan(ashState(d, now), hopperModel(d, now), pct);

  it('de fábrica avisa al 50 %', () => expect(DEFAULT_ASH_NOTIFY_PCT).toBe(50));

  it('dice cuánto pellet falta por quemar hasta el porcentaje elegido', () => {
    const d = base();
    const emptied = ash(2, 0);
    d.records.push(level(2, 0, 80), emptied);
    const p = plan(d, t(4, 0), 50)!;
    // Llenan 1000 kg y van 36: faltan 464 para el 50 %.
    expect(p.remainingKg).toBeCloseTo(464, 0);
    expect(p.kgPerHour).toBeCloseTo(3, 1);
    expect(p.key).toBe(`${emptied.id}:50`);
  });

  it('si ya se ha pasado, no pierde el aviso; al vaciar es otro aviso', () => {
    const d = base();
    d.settings.ashAlertKg = 60;
    d.records.push(level(2, 0, 80), ash(2, 0));
    const p = plan(d, t(4, 0), 50)!;
    expect(p.remainingKg).toBe(0);
    d.records.push(ash(4, 0));
    const q = plan(d, t(4, 1), 50)!;
    expect(q.key).not.toBe(p.key);
    expect(q.remainingKg).toBeGreaterThan(0);
  });

  it('sin vaciado apuntado no hay aviso', () => {
    const d = base();
    d.records.push(level(2, 0, 80));
    expect(plan(d, t(4, 0), 50)).toBeNull();
  });
});
