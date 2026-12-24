import { describe, expect, it } from 'vitest';
import { createInitialData } from '../data/seed';
import { photoCalibration, photoKg, photoPercent, windowFraction, windowFractionOf } from './photoLevel';
import { todayIso } from './dates';
import type { AppData, NewRecord } from './types';

let n = 0;
const add = (d: AppData, r: NewRecord, at: number): AppData => ({ ...d, records: [...d.records, { ...r, id: `p${++n}`, createdAt: at } as never] });
const H = 3600_000;
const base = Date.UTC(2026, 10, 12, 10);

describe('nivel por foto', () => {
  it('posición en el visor', () => {
    expect(windowFraction(0.2, 0.5, 0.8)).toBe(0.5);
    expect(photoPercent(0.2, 0.2, 0.8)).toBe(100);
    expect(photoPercent(0.2, 0.9, 0.8)).toBe(0);
    expect(windowFraction(0.8, 0.5, 0.2)).toBeNull();
  });

  it('sin calibrar, el visor representa toda la tolva', () => {
    expect(photoKg(0.4, { kgPerWindow: null, pairs: 0 }, 240)).toEqual({ kg: 103, percent: 43 }); // 16 + 52 kg bajo el visor + 35 a la vista
    expect(photoKg(0.4, { kgPerWindow: null, pairs: 0 }, null)).toEqual({ kg: null, percent: 40 });
  });

  it('del nivel de la tolva a la altura del pellet en el visor', () => {
    const cal = { kgPerWindow: 87, pairs: 1 };
    for (const f of [0.1, 0.5, 0.8]) expect(Math.abs(windowFractionOf(photoKg(f, cal, 240).percent, cal, 240) - f)).toBeLessThan(0.02);
    expect(windowFractionOf(100, cal, 240)).toBe(1);
    expect(windowFractionOf(10, cal, 240)).toBe(0); // por debajo del visor
    expect(windowFractionOf(40, { kgPerWindow: null, pairs: 0 }, null)).toBe(0.4);
  });

  it('calibra con una foto antes y otra después de recargar, sin ver nunca la tolva vacía', () => {
    let d = createInitialData();
    d = add(d, { kind: 'level', date: '2026-11-12', percent: 40, approximate: false, photo: 0.3, notes: '' }, base);
    d = add(d, { kind: 'refill', date: '2026-11-12', bags: 4, kg: null, notes: '' }, base + 0.1 * H); // 60 kg
    d = add(d, { kind: 'level', date: '2026-11-12', percent: 70, approximate: false, photo: 0.9, notes: '' }, base + 0.2 * H);
    const cal = photoCalibration(d);
    expect(cal).toEqual({ kgPerWindow: 100, pairs: 1 }); // 60 kg / 0,6 del visor
    // Bajo el visor quedan 16 + 60 = 76 kg; a mitad de visor: 76 + 50 = 126 kg
    expect(photoKg(0.5, cal, 240)).toEqual({ kg: 126, percent: 53 });
  });

  it('la foto recién hecha ya calibra, y las parejas antiguas mal medidas no cuentan', () => {
    let d = createInitialData();
    // 60 kg que suben solo 0,32 del visor: abarcaría 187 kg, imposible en esta tolva.
    d = add(d, { kind: 'level', date: '2026-11-12', percent: 40, approximate: false, photo: 0.3, notes: '' }, base);
    d = add(d, { kind: 'refill', date: '2026-11-12', bags: 4, kg: null, notes: '' }, base + 0.1 * H);
    d = add(d, { kind: 'level', date: '2026-11-12', percent: 65, approximate: false, photo: 0.62, notes: '' }, base + 0.2 * H);
    expect(photoCalibration(d)).toEqual({ kgPerWindow: null, pairs: 0 });
    // Caso real: del 10 % al 79 % del visor con 4 sacos.
    const today = todayIso();
    d = add(d, { kind: 'level', date: today, percent: 30, approximate: false, photo: 0.1, notes: '' }, Date.now() - H);
    d = add(d, { kind: 'refill', date: today, bags: 4, kg: null, notes: '' }, Date.now() - H / 2);
    // Antes de la foto, el 3D ya enseña el pellet cerca de donde está.
    expect(windowFractionOf(55, photoCalibration(d), 240)).toBeGreaterThan(0.7);
    const cal = photoCalibration(d, 0.7925);
    expect(cal.pairs).toBe(1);
    expect(Math.round(cal.kgPerWindow!)).toBe(87);
    expect(photoKg(0.7925, cal, 240).percent).toBe(57);
  });

  it('ignora parejas con consumos en medio, recargas sin cantidad o pellet fuera del visor', () => {
    let d = createInitialData();
    d = add(d, { kind: 'level', date: '2026-11-12', percent: 0, approximate: false, photo: 0, notes: '' }, base);
    d = add(d, { kind: 'refill', date: '2026-11-12', bags: 4, kg: null, notes: '' }, base + 0.1 * H);
    d = add(d, { kind: 'level', date: '2026-11-12', percent: 50, approximate: false, photo: 0.5, notes: '' }, base + 0.2 * H);
    d = add(d, { kind: 'refill', date: '2026-11-12', bags: null, kg: null, notes: '' }, base + 0.3 * H);
    d = add(d, { kind: 'level', date: '2026-11-12', percent: 90, approximate: false, photo: 0.9, notes: '' }, base + 0.4 * H);
    expect(photoCalibration(d).pairs).toBe(0);
  });
});
