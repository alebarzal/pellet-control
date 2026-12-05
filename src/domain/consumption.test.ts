import { describe, expect, it } from 'vitest';
import { sampleData } from '../test/fixtures';
import { getDailyConsumption } from './calc';
import { consumptionReport, HDD_BASE_C, hddAt, kgPerHdd, periodRange, rangeStats, seasonBounds } from './consumption';
import type { AppData, PelletRecord } from './types';

let n = 0;
const cons = (date: string, kg: number, endDate = date) =>
  ({ id: `c${++n}`, kind: 'consumption', date, endDate, kg, bags: null, notes: '', createdAt: Date.parse(date) + n }) as PelletRecord;
const buy = (date: string, bags: number, price: number) =>
  ({ id: `p${++n}`, kind: 'purchase', date, brand: '', supplier: '', bags, pricePerBag: price, totalCost: bags * price, bagWeightKg: 15, notes: '', createdAt: Date.parse(date) }) as PelletRecord;

/** Sin registros de consumo ni lecturas de nivel; temporada desde el 1 de octubre. */
function empty(): AppData {
  const d = sampleData();
  return { ...d, records: [], settings: { ...d.settings, seasonStart: '2026-10-01', seasonEnd: '2027-05-31' } };
}

const withTemps = (d: AppData, days: { date: string; mean: number }[]): AppData => ({
  ...d,
  climate: { ...d.climate, outdoor: { fetchedAt: '', lat: 0, lon: 0, current: null, daily: days.map((x) => ({ ...x, min: x.mean - 3, max: x.mean + 3 })) } },
});

describe('getDailyConsumption', () => {
  it('sin datos devuelve un mapa vacío', () => {
    expect(getDailyConsumption(empty()).size).toBe(0);
  });

  it('un registro de un día va entero a ese día', () => {
    const d = empty();
    d.records.push(cons('2026-12-03', 14));
    expect([...getDailyConsumption(d)]).toEqual([['2026-12-03', 14]]);
  });

  it('reparte un periodo a partes iguales entre sus días', () => {
    const d = empty();
    d.records.push(cons('2026-12-01', 40, '2026-12-04'));
    const m = getDailyConsumption(d);
    expect(m.size).toBe(4);
    for (const v of m.values()) expect(v).toBeCloseTo(10, 10);
  });

  it('un periodo que cruza dos meses reparte los kg entre ambos', () => {
    const d = empty();
    // 29 nov – 2 dic: 4 días, 2 en cada mes.
    d.records.push(cons('2026-11-29', 60, '2026-12-02'));
    const r = consumptionReport(d, 'temporada', '2026-12-10');
    const nov = r.charts.months.find((m) => m.month === '2026-11')!;
    const dec = r.charts.months.find((m) => m.month === '2026-12')!;
    expect(nov.kg).toBeCloseTo(30, 10);
    expect(dec.kg).toBeCloseTo(30, 10);
  });

  it('suma dos registros del mismo día', () => {
    const d = empty();
    d.records.push(cons('2026-12-03', 5), cons('2026-12-03', 7));
    expect(getDailyConsumption(d).get('2026-12-03')).toBe(12);
  });
});

describe('medias y periodos', () => {
  it('la media solo cuenta los días con datos', () => {
    const daily = new Map([
      ['2026-12-01', 10],
      ['2026-12-03', 20],
    ]);
    const s = rangeStats(daily, '2026-12-01', '2026-12-05');
    expect(s.days).toBe(5);
    expect(s.covered).toBe(2);
    expect(s.kg).toBe(30);
    expect(s.avg).toBe(15);
  });

  it('sin datos la media es null', () => {
    expect(rangeStats(new Map(), '2026-12-01', '2026-12-05').avg).toBeNull();
  });

  it('rangos de cada periodo', () => {
    const d = empty();
    expect(periodRange('mes', d, '2026-12-05')).toMatchObject({ from: '2026-12-01', to: '2026-12-05', label: 'diciembre' });
    expect(periodRange('30d', d, '2026-12-05')).toMatchObject({ from: '2026-11-06', to: '2026-12-05' });
    expect(periodRange('temporada', d, '2026-12-05')).toMatchObject({ from: '2026-10-01', to: '2026-12-05' });
    expect(seasonBounds(d, '2027-02-01')).toEqual({ start: '2026-10-01', end: '2027-05-31' });
  });

  it('la semana es el consumo real de 7 días y compara con los 7 anteriores', () => {
    const d = empty();
    for (let i = 1; i <= 14; i++) d.records.push(cons(`2026-12-${String(i).padStart(2, '0')}`, i <= 7 ? 10 : 12));
    const r = consumptionReport(d, 'mes', '2026-12-14');
    expect(r.week.last.kg).toBe(84);
    expect(r.week.prev.kg).toBe(70);
    expect(r.week.change).toBeCloseTo(0.2, 10);
    expect(r.week.bagsPerWeek).toBeCloseTo(84 / 15, 10);
  });

  it('proyección del mes: media diaria del mes × días del mes, con su coste', () => {
    const d = empty();
    d.records.push(buy('2026-10-05', 10, 6), cons('2026-12-01', 10), cons('2026-12-02', 20));
    const r = consumptionReport(d, 'mes', '2026-12-02');
    expect(r.month.dayOfMonth).toBe(2);
    expect(r.month.daysInMonth).toBe(31);
    expect(r.month.projectionKg).toBeCloseTo(15 * 31, 10);
    // 6 €/saco de 15 kg = 0,40 €/kg.
    expect(r.price).toEqual({ perKg: 0.4, source: 'temporada' });
    expect(r.month.projectionCost).toBeCloseTo(15 * 31 * 0.4, 10);
  });

  it('mes en curso al día 1 sin datos: sin proyección', () => {
    const d = empty();
    d.records.push(cons('2026-11-30', 10));
    const r = consumptionReport(d, 'mes', '2026-12-01');
    expect(r.month.dayOfMonth).toBe(1);
    expect(r.month.covered).toBe(0);
    expect(r.month.projectionKg).toBeNull();
    expect(r.period.avg).toBeNull();
  });

  it('mes en curso al día 1 con datos de ese día', () => {
    const d = empty();
    d.records.push(cons('2026-12-01', 12));
    const r = consumptionReport(d, 'mes', '2026-12-01');
    expect(r.month.projectionKg).toBe(12 * 31);
  });

  it('media mensual de la temporada solo con meses completos', () => {
    const d = empty();
    // Noviembre solo a medias: no cuenta como completo.
    d.records.push(cons('2026-11-20', 110, '2026-11-30'));
    expect(consumptionReport(d, 'temporada', '2026-12-05').seasonMonthly).toBeNull();
    // Noviembre entero: 300 kg.
    d.records.push(cons('2026-11-01', 190, '2026-11-19'));
    expect(consumptionReport(d, 'temporada', '2026-12-05').seasonMonthly).toEqual({ kg: 300, months: 1 });
  });

  it('comparativa con la temporada anterior a la misma fecha', () => {
    const d = empty();
    expect(consumptionReport(d, 'temporada', '2026-12-05').previous).toBeNull();
    d.records.push(cons('2025-11-10', 50), cons('2026-01-10', 99), cons('2026-11-10', 70));
    const p = consumptionReport(d, 'temporada', '2026-12-05').previous!;
    // Lo de enero de 2026 queda después de la misma fecha de la temporada anterior.
    expect(p.kg).toBe(50);
    expect(p.from).toBe('2025-10-01');
    expect(p.to).toBe('2025-12-05');
  });

  it('coste de la temporada hasta hoy y proyectado hasta el 31 de mayo', () => {
    const d = empty();
    d.records.push(buy('2026-10-05', 10, 6));
    for (let i = 6; i <= 30; i++) d.records.push(cons(`2026-11-${String(i).padStart(2, '0')}`, 10));
    const r = consumptionReport(d, 'temporada', '2026-11-30');
    expect(r.seasonCost!.toDate).toBeCloseTo(250 * 0.4, 10);
    expect(r.seasonCost!.rateSource).toBe('30d');
    expect(r.seasonCost!.remainingDays).toBe(182);
    expect(r.seasonCost!.projected).toBeCloseTo((250 + 10 * 182) * 0.4, 6);
    expect(r.charts.cost.at(-1)!.date).toBe('2027-05-31');
  });
});

describe('grados-día', () => {
  it('base 18 °C y nunca negativos', () => {
    expect(HDD_BASE_C).toBe(18);
    expect(hddAt(8)).toBe(10);
    expect(hddAt(21)).toBe(0);
  });

  it('kg por grado-día solo con días que tienen consumo y temperatura', () => {
    let d = empty();
    d.records.push(cons('2026-12-01', 20), cons('2026-12-02', 10), cons('2026-12-03', 30));
    d = withTemps(d, [
      { date: '2026-12-01', mean: 8 },
      { date: '2026-12-02', mean: 13 },
    ]);
    const r = kgPerHdd(d, getDailyConsumption(d), '2026-12-01', '2026-12-03')!;
    // (20 + 10) kg / (10 + 5) grados-día; el día 3 no tiene temperatura.
    expect(r.days).toBe(2);
    expect(r.value).toBeCloseTo(2, 10);
  });

  it('sin temperaturas no hay valor', () => {
    const d = empty();
    d.records.push(cons('2026-12-01', 20));
    expect(kgPerHdd(d, getDailyConsumption(d), '2026-12-01', '2026-12-01')).toBeNull();
  });
});
