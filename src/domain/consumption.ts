import { effectivePricePerKg, getDailyConsumption, purchaseSummary } from './calc';
import { outdoorByDate } from './climate';
import { addDays, diffDays, fromIso, monthKey, monthRange, todayIso } from './dates';
import type { AppData } from './types';

/**
 * Métricas de la pestaña Consumo. Todo sale de `getDailyConsumption` (kg por día, con los periodos
 * repartidos a partes iguales entre sus días).
 */

/** Fin de la temporada de calefacción (mes-día). La temporada empieza en la fecha de Configuración. */
export const SEASON_END_MONTH_DAY = '05-31';

/** Temperatura base de los grados-día de esta pestaña: grados-día = max(0, 18 − media exterior). */
export const HDD_BASE_C = 18;

/** Un mes terminado cuenta como «completo» si tiene datos al menos en esta parte de sus días. */
const COMPLETE_MONTH_COVERAGE = 0.8;

export type PeriodKey = 'mes' | '30d' | 'temporada';

export const PERIODS: { value: PeriodKey; label: string }[] = [
  { value: 'mes', label: 'Este mes' },
  { value: '30d', label: 'Últimos 30 días' },
  { value: 'temporada', label: 'Temporada' },
];

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const monthName = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1];

export const daysInMonth = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

const minIso = (a: string, b: string) => (a < b ? a : b);
const maxIso = (a: string, b: string) => (a > b ? a : b);

/* ───────────── Rangos ───────────── */

export interface RangeStats {
  from: string;
  to: string;
  /** Días del calendario en el rango. */
  days: number;
  /** Días con datos de consumo. */
  covered: number;
  kg: number;
  /** Media diaria de los días con datos (null sin datos). */
  avg: number | null;
}

export function rangeStats(daily: Map<string, number>, from: string, to: string): RangeStats {
  if (to < from) return { from, to, days: 0, covered: 0, kg: 0, avg: null };
  const days = diffDays(from, to) + 1;
  let kg = 0;
  let covered = 0;
  for (let i = 0; i < days; i++) {
    const v = daily.get(addDays(from, i));
    if (v != null) {
      kg += v;
      covered++;
    }
  }
  return { from, to, days, covered, kg, avg: covered ? kg / covered : null };
}

/** Temporada que contiene `today` (o la última empezada): de la fecha de inicio de Configuración al 31 de mayo. */
export function seasonBounds(data: AppData, today = todayIso()): { start: string; end: string } {
  const startMd = data.settings.seasonStart.slice(5);
  let y = Number(today.slice(0, 4));
  if (today.slice(5) < startMd) y--;
  const start = `${y}-${startMd}`;
  const endYear = SEASON_END_MONTH_DAY < startMd ? y + 1 : y;
  return { start, end: `${endYear}-${SEASON_END_MONTH_DAY}` };
}

export function periodRange(key: PeriodKey, data: AppData, today = todayIso()): { from: string; to: string; label: string } {
  if (key === 'mes') return { from: `${monthKey(today)}-01`, to: today, label: monthName(monthKey(today)) };
  if (key === '30d') return { from: addDays(today, -29), to: today, label: 'los últimos 30 días' };
  const s = seasonBounds(data, today);
  return { from: s.start, to: minIso(today, s.end), label: 'la temporada' };
}

/* ───────────── Precio de referencia ───────────── */

export interface ReferencePrice {
  perKg: number;
  /** temporada: media ponderada de las compras de la temporada · general: sin compras esta temporada. */
  source: 'temporada' | 'general';
}

/** Precio con el que se valora todo el consumo de la pestaña: media ponderada de las compras de la temporada. */
export function referencePrice(data: AppData, today = todayIso()): ReferencePrice | null {
  const s = seasonBounds(data, today);
  const season = purchaseSummary(data, (p) => p.date >= s.start && p.date <= s.end).avgPricePerKg;
  if (season != null) return { perKg: season, source: 'temporada' };
  const any = effectivePricePerKg(data);
  return any != null ? { perKg: any, source: 'general' } : null;
}

/* ───────────── Grados-día ───────────── */

export const hddAt = (meanC: number) => Math.max(0, HDD_BASE_C - meanC);

/** kg por grado-día en un rango: solo los días con consumo y temperatura conocida. */
export function kgPerHdd(data: AppData, daily: Map<string, number>, from: string, to: string): { value: number; days: number; hdd: number } | null {
  const temps = outdoorByDate(data);
  let kg = 0;
  let h = 0;
  let days = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const v = daily.get(d);
    const t = temps.get(d);
    if (v == null || !t) continue;
    kg += v;
    h += hddAt(t.mean);
    days++;
  }
  return days && h > 0.5 ? { value: kg / h, days, hdd: h } : null;
}

/* ───────────── Informe completo ───────────── */

export interface ConsumptionReport {
  today: string;
  period: { key: PeriodKey; label: string } & RangeStats;
  season: RangeStats & { start: string; end: string };
  price: ReferencePrice | null;
  week: {
    last: RangeStats;
    prev: RangeStats;
    /** Variación de la media diaria frente a los 7 días anteriores (0,12 = +12 %). */
    change: number | null;
    bagsPerWeek: number | null;
  };
  month: RangeStats & {
    key: string;
    dayOfMonth: number;
    daysInMonth: number;
    projectionKg: number | null;
    projectionCost: number | null;
  };
  /** Media de los meses completos de la temporada (null si no hay ninguno). */
  seasonMonthly: { kg: number; months: number } | null;
  seasonCost: {
    toDate: number;
    projected: number;
    /** kg/día usados para proyectar el resto de la temporada y de dónde salen. */
    rate: number;
    rateSource: '30d' | 'temporada';
    remainingDays: number;
  } | null;
  /** Temporada anterior hasta la misma fecha (null si no hay datos). */
  previous: { kg: number; covered: number; from: string; to: string } | null;
  hdd: { period: ReturnType<typeof kgPerHdd>; season: ReturnType<typeof kgPerHdd>; hasTemps: boolean };
  charts: {
    months: { month: string; kg: number; current: boolean; projected: number }[];
    monthlyAvg: number | null;
    days30: { date: string; kg: number | null; temp: number | null }[];
    periodDays: { date: string; kg: number | null; temp: number | null }[];
    cost: { date: string; real: number | null; projected: number | null }[];
    heatmap: { date: string; kg: number | null; future: boolean }[];
  };
}

export function consumptionReport(data: AppData, key: PeriodKey, today = todayIso()): ConsumptionReport {
  const daily = getDailyConsumption(data);
  const temps = outdoorByDate(data);
  const price = referencePrice(data, today);
  const bag = data.settings.bagWeightKg;

  const pr = periodRange(key, data, today);
  const period = { key, label: pr.label, ...rangeStats(daily, pr.from, pr.to) };
  const sb = seasonBounds(data, today);
  const seasonTo = minIso(today, sb.end);
  const season = { ...rangeStats(daily, sb.start, seasonTo), start: sb.start, end: sb.end };

  // Semana: los 7 días reales, no una media × 7.
  const last = rangeStats(daily, addDays(today, -6), today);
  const prev = rangeStats(daily, addDays(today, -13), addDays(today, -7));
  const change = last.avg != null && prev.avg != null && prev.avg > 0 ? last.avg / prev.avg - 1 : null;

  const mk = monthKey(today);
  const dim = daysInMonth(mk);
  const ms = rangeStats(daily, `${mk}-01`, today);
  const projectionKg = ms.avg != null ? ms.avg * dim : null;
  const month = {
    ...ms,
    key: mk,
    dayOfMonth: Number(today.slice(8, 10)),
    daysInMonth: dim,
    projectionKg,
    projectionCost: projectionKg != null && price ? projectionKg * price.perKg : null,
  };

  // Meses de la temporada (para la media mensual y la gráfica).
  const seasonMonths = monthRange(monthKey(sb.start), monthKey(seasonTo));
  const monthStats = seasonMonths.map((m) => {
    const from = maxIso(`${m}-01`, sb.start);
    const to = minIso(`${m}-${String(daysInMonth(m)).padStart(2, '0')}`, seasonTo);
    return { month: m, ...rangeStats(daily, from, to) };
  });
  const complete = monthStats.filter((m) => m.month < mk && m.covered >= daysInMonth(m.month) * COMPLETE_MONTH_COVERAGE);
  const seasonMonthly = complete.length ? { kg: complete.reduce((s, m) => s + m.kg, 0) / complete.length, months: complete.length } : null;

  // Coste de la temporada y proyección hasta el final.
  const recent = rangeStats(daily, addDays(today, -29), today);
  const rate = recent.avg ?? season.avg;
  const rateSource: '30d' | 'temporada' = recent.avg != null ? '30d' : 'temporada';
  const remainingDays = today < sb.end ? diffDays(today, sb.end) : 0;
  const seasonCost =
    price && rate != null
      ? { toDate: season.kg * price.perKg, projected: (season.kg + rate * remainingDays) * price.perKg, rate, rateSource, remainingDays }
      : null;

  // Temporada anterior, hasta la misma fecha.
  const prevFrom = addYears(sb.start, -1);
  const prevTo = addYears(seasonTo, -1);
  const ps = rangeStats(daily, prevFrom, prevTo);
  const previous = ps.covered ? { kg: ps.kg, covered: ps.covered, from: prevFrom, to: prevTo } : null;

  const hasTemps = temps.size > 0;
  const hdd = { period: kgPerHdd(data, daily, period.from, period.to), season: kgPerHdd(data, daily, season.from, season.to), hasTemps };

  /* Gráficas */
  const months = monthStats.map((m) => {
    const current = m.month === mk;
    return { month: m.month, kg: m.kg, current, projected: current && projectionKg != null ? Math.max(0, projectionKg - m.kg) : 0 };
  });
  const dayRow = (date: string) => ({ date, kg: daily.get(date) ?? null, temp: temps.get(date)?.mean ?? null });
  const days30 = Array.from({ length: 30 }, (_, i) => dayRow(addDays(today, i - 29)));
  const periodDays = key === 'temporada' ? [] : Array.from({ length: period.days }, (_, i) => dayRow(addDays(period.from, i)));

  const cost: ConsumptionReport['charts']['cost'] = [];
  if (price) {
    let acc = 0;
    for (let d = sb.start; d <= seasonTo; d = addDays(d, 1)) {
      acc += (daily.get(d) ?? 0) * price.perKg;
      cost.push({ date: d, real: acc, projected: d === seasonTo && rate != null ? acc : null });
    }
    if (rate != null) {
      for (let i = 1; i <= remainingDays; i++) {
        acc += rate * price.perKg;
        cost.push({ date: addDays(seasonTo, i), real: null, projected: acc });
      }
    }
  }

  const heatmap: ConsumptionReport['charts']['heatmap'] = [];
  for (let d = sb.start; d <= sb.end; d = addDays(d, 1)) heatmap.push({ date: d, kg: daily.get(d) ?? null, future: d > today });

  return {
    today,
    period,
    season,
    price,
    week: { last, prev, change, bagsPerWeek: last.covered ? last.kg / bag : null },
    month,
    seasonMonthly,
    seasonCost,
    previous,
    hdd,
    charts: { months, monthlyAvg: seasonMonthly?.kg ?? null, days30, periodDays, cost, heatmap },
  };
}

function addYears(iso: string, n: number): string {
  const d = fromIso(iso);
  const y = d.getFullYear() + n;
  // 29 de febrero → 28 si el año no es bisiesto.
  const m = d.getMonth();
  const day = Math.min(d.getDate(), new Date(y, m + 1, 0).getDate());
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/* ───────────── Periodo elegido (se guarda en el móvil) ───────────── */

const PERIOD_KEY = 'pellet-control:consumo-periodo';

export function loadPeriod(): PeriodKey {
  try {
    const v = localStorage.getItem(PERIOD_KEY);
    if (v === 'mes' || v === '30d' || v === 'temporada') return v;
  } catch {
    /* sin almacenamiento */
  }
  return 'mes';
}

export function savePeriod(v: PeriodKey) {
  try {
    localStorage.setItem(PERIOD_KEY, v);
  } catch {
    /* sin almacenamiento: no se recuerda */
  }
}
