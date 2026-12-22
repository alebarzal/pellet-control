import { consumptionStats, refillKg, sortRecords, statsData } from './calc';
import { boilerSpec, DOMUSA_DX } from './boiler';
import { toIso } from './dates';
import { hopperModel, recordTime, type HopperModel } from './hopperModel';
import type { AppData, AshRecord, PelletRecord, RefillRecord } from './types';

/**
 * Cenicero de la caldera.
 *
 * La propia caldera no mide la ceniza: cuenta los kg de pellet quemados desde el último vaciado y avisa
 * (E-43) al llegar a una cifra fija. Según el manual de la Domusa Bioclass iC DX («Aviso de vaciado de
 * cenicero»), 750 kg la DX 18 y 1000 kg la DX 25 y la DX 35. Aquí se hace lo mismo con el pellet que
 * calcula la app, y además se estima la ceniza que hay dentro con el % de cenizas del pellet.
 */

/** Si no se reconoce el modelo de caldera ni se ha fijado a mano. */
export const DEFAULT_ASH_ALERT_KG = 1000;

/** Cifras del manual de Domusa para cada potencia. */
export const ASH_MODELS: { label: string; kg: number }[] = Object.values(DOMUSA_DX).map((m) => ({ label: m.label, kg: m.ashAlertKg }));

/** Cenizas de un pellet ENplus A1 normal (la norma admite hasta 0,7 %). */
export const DEFAULT_ASH_PCT = 0.5;

/** Densidad aparente de la ceniza suelta de pellet, en kg por litro (aproximada: va de 0,3 a 0,5). */
export const ASH_KG_PER_LITRE = 0.4;

/** A partir de esta parte llena conviene vaciarlo (la caldera parpadea desde el 75 %). */
export const ASH_WARN_FILL = 0.75;

/** Porcentaje de fábrica para la notificación del móvil. */
export const DEFAULT_ASH_NOTIFY_PCT = 50;

const DAY = 24 * 3600_000;

export interface AshState {
  /** Último vaciado registrado (null si aún no se ha apuntado ninguno). */
  emptied: { id: string; date: string; at: number } | null;
  /** kg de pellet quemados desde el vaciado. */
  burnedKg: number | null;
  /** tolva: con el nivel calculado de la tolva y las recargas · media: consumo medio · recargas: pellet echado. */
  method: 'tolva' | 'media' | 'recargas' | null;
  /** kg de pellet con los que se llena el cenicero. */
  alertKg: number;
  /** Parte llena (0–1, puede pasar de 1). */
  fill: number | null;
  /** % de cenizas del pellet usado en la estimación. */
  ashPct: number;
  /** Marca de la que sale ese %, o null si es el valor típico. */
  ashPctBrand: string | null;
  /** Ceniza estimada dentro del cenicero. */
  ashKg: number | null;
  ashLitres: number | null;
  /** Ceniza que cabe hasta el aviso, con el mismo pellet. */
  capacityAshKg: number;
  capacityLitres: number;
  /** kg de pellet al día previstos. */
  dailyKg: number | null;
  /** Cuándo llegaría al aviso (null si no se puede prever o ya ha llegado). */
  fullAt: number | null;
}

/** kg de pellet con los que se llena el cenicero: el fijado en Configuración o el de fábrica del modelo de caldera. */
export const ashAlertKg = (data: AppData) => data.settings.ashAlertKg ?? defaultAshAlertKg(data.settings);
export const defaultAshAlertKg = (s: AppData['settings']) => boilerSpec(s)?.ashAlertKg ?? DEFAULT_ASH_ALERT_KG;

export function lastAshEmpty(data: AppData): AshRecord | null {
  return sortRecords(data.records.filter((r): r is AshRecord => r.kind === 'ash')).at(-1) ?? null;
}

/** % de cenizas del pellet que se está quemando: el de la ficha de la marca de la última compra, si se conoce. */
export function pelletAshPct(data: AppData): { pct: number; brand: string | null } {
  const last = sortRecords(data.records.filter((r) => r.kind === 'purchase')).at(-1);
  const brand = last?.kind === 'purchase' ? last.brand.trim().toLowerCase() : '';
  if (brand) {
    const p = data.market.find((m) => m.brand.trim().toLowerCase() === brand && m.quality.ashPct != null && m.quality.ashPct > 0 && m.quality.ashPct < 5);
    if (p) return { pct: p.quality.ashPct!, brand: p.brand };
  }
  return { pct: DEFAULT_ASH_PCT, brand: null };
}

/** Los datos tal como estaban en el momento `t` (solo los registros apuntados hasta entonces). */
function asOf(data: AppData, t: number): AppData {
  return { ...data, records: data.records.filter((r) => recordTime(r) <= t) };
}

/** kg en la tolva en el momento `t`, con el mismo cálculo que la tarjeta de la tolva. */
function hopperKgAt(data: AppData, t: number): number | null {
  return hopperModel(asOf(data, t), t)?.kg ?? null;
}

/** kg de pellet quemados entre `from` y `now`. */
export function burnedBetween(data: AppData, from: number, now: number): { kg: number; method: NonNullable<AshState['method']> } | null {
  if (now <= from) return { kg: 0, method: 'tolva' };
  const refills = data.records.filter((r): r is RefillRecord => r.kind === 'refill' && recordTime(r) > from && recordTime(r) <= now);
  const cap = data.settings.hopperCapacityKg;

  // 1. Tolva: lo que había + lo que se echó − lo que queda.
  const k0 = hopperKgAt(data, from);
  const k1 = hopperKgAt(data, now);
  if (cap && k0 != null && k1 != null) {
    let added = 0;
    for (const r of refills) {
      const kg = refillKg(r, data.settings);
      // Recarga sin cantidad: se supone que se llenó.
      added += kg ?? Math.max(0, cap - (hopperKgAt(data, recordTime(r) - 1) ?? 0));
    }
    return { kg: Math.max(0, k0 + added - k1), method: 'tolva' };
  }

  // 2. Consumo medio de los últimos días.
  const avg = consumptionStats(statsData(data), toIso(new Date(now))).avgDailyKg;
  if (avg != null) return { kg: (avg * (now - from)) / DAY, method: 'media' };

  // 3. Lo que se ha echado a la tolva (todo lo que entra acaba quemándose).
  const known = refills.map((r) => refillKg(r, data.settings)).filter((k): k is number => k != null);
  if (known.length) return { kg: known.reduce((s, k) => s + k, 0), method: 'recargas' };
  return null;
}

export function ashState(data: AppData, now = Date.now()): AshState {
  const alertKg = ashAlertKg(data);
  const { pct, brand } = pelletAshPct(data);
  const capacityAshKg = (alertKg * pct) / 100;
  const rec = lastAshEmpty(data);
  const empty: AshState = {
    emptied: null,
    burnedKg: null,
    method: null,
    alertKg,
    fill: null,
    ashPct: pct,
    ashPctBrand: brand,
    ashKg: null,
    ashLitres: null,
    capacityAshKg,
    capacityLitres: capacityAshKg / ASH_KG_PER_LITRE,
    dailyKg: null,
    fullAt: null,
  };
  if (!rec) return empty;
  const at = recordTime(rec as PelletRecord);
  const b = burnedBetween(data, at, Math.max(now, at));
  const m = hopperModel(data, now);
  const dailyKg = m?.dailyKg ?? consumptionStats(statsData(data), toIso(new Date(now))).avgDailyKg ?? null;
  const out: AshState = { ...empty, emptied: { id: rec.id, date: rec.date, at }, dailyKg };
  if (!b) return out;
  const ashKg = (b.kg * pct) / 100;
  const remaining = alertKg - b.kg;
  return {
    ...out,
    burnedKg: b.kg,
    method: b.method,
    fill: b.kg / alertKg,
    ashKg,
    ashLitres: ashKg / ASH_KG_PER_LITRE,
    fullAt: remaining > 0 && dailyKg != null && dailyKg > 0 ? now + (remaining / dailyKg) * DAY : null,
  };
}

/** Lo que necesita el móvil para avisar del cenicero con la app cerrada. */
export interface AshNotifyPlan {
  /** Identifica el aviso (vaciado y porcentaje): cada uno se envía una sola vez. */
  key: string;
  /** kg de pellet que faltan por quemar (0 = ya ha llegado). */
  remainingKg: number;
  /** kg por hora de quemador (0 si no se calcula con el enchufe). */
  kgPerHour: number;
  /** kg al día previstos, para cuando no hay lectura del enchufe. */
  kgPerDay: number;
  /** kg quemados desde el vaciado y kg con los que se llena, para decir el porcentaje en el aviso. */
  burnedKg: number;
  alertKg: number;
}

/**
 * Plan del aviso en segundo plano. Si ya se ha llegado al porcentaje se devuelve igual, con 0 kg por quemar: así
 * el aviso no se pierde cuando se cruza con la app abierta. Null si no hay vaciado apuntado o datos para calcularlo.
 */
export function ashNotifyPlan(s: AshState, m: HopperModel | null, percent: number): AshNotifyPlan | null {
  if (!s.emptied || s.burnedKg == null || s.alertKg <= 0) return null;
  const remainingKg = Math.max(0, (s.alertKg * percent) / 100 - s.burnedKg);
  const kgPerHour = m?.method === 'quemador' && m.rate ? m.rate.kgPerHour : 0;
  const kgPerDay = s.dailyKg ?? 0;
  if (remainingKg > 0 && kgPerHour <= 0 && kgPerDay <= 0) return null;
  return { key: `${s.emptied.id}:${percent}`, remainingKg, kgPerHour, kgPerDay, burnedKg: s.burnedKg, alertKg: s.alertKg };
}
