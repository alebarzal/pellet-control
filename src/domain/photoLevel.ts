import { sortRecords } from './calc';
import type { AppData, LevelRecord } from './types';

/**
 * Posición del pellet dentro del visor (0 = abajo del visor, 1 = arriba), a partir de tres marcas sobre
 * una foto (posiciones verticales 0 = arriba de la imagen, 1 = abajo). Null si las marcas no tienen sentido.
 */
export function windowFraction(top: number, surface: number, bottom: number): number | null {
  const span = bottom - top;
  if (!Number.isFinite(span) || span < 0.05) return null;
  return Math.max(0, Math.min(1, (bottom - surface) / span));
}

/** Porcentaje del visor (0–100), para compatibilidad. */
export function photoPercent(top: number, surface: number, bottom: number): number | null {
  const f = windowFraction(top, surface, bottom);
  return f == null ? null : Math.round(f * 100);
}

/** Marcas por defecto (extremos del visor y superficie). */
export const DEFAULT_MARKS = { full: 0.18, surface: 0.5, empty: 0.85 };

/**
 * Medido en una DX 18 (240 kg): 60 kg de recarga suben el pellet del 10 % al 79 % del visor, así que el visor
 * abarca unos 87 kg. Vale mientras no haya recargas propias con las que calibrar.
 */
const WINDOW_SHARE = 87 / 240;
/** Fuera de estos márgenes (parte de la capacidad) una pareja de fotos está mal medida: el visor no puede abarcar eso. */
const MIN_SHARE = 0.22;
const MAX_SHARE = 0.6;
/**
 * Bajo el visor (empieza a 64 cm del suelo) hay 34 cm rectos, con los mismos kg por cm que el visor (56 cm), y el
 * embudo, de unos 16 kg. Por encima del visor también cabe pellet: verlo lleno no es tener la tolva llena.
 */
const STRAIGHT_BELOW = 34 / 56.4;
const FUNNEL_SHARE = 16 / 240;

/** kg que abarca el visor y kg que quedan por debajo. */
function windowKg(cal: PhotoCalibration, capacityKg: number) {
  const span = cal.kgPerWindow ?? WINDOW_SHARE * capacityKg;
  return { span, below: FUNNEL_SHARE * capacityKg + STRAIGHT_BELOW * span };
}

/**
 * Lo contrario de photoKg: a qué altura del visor (0 = abajo, 1 = arriba) se ve el pellet con ese nivel de tolva.
 * 0 también si queda por debajo del visor.
 */
export function windowFractionOf(percent: number, cal: PhotoCalibration, capacityKg: number | null): number {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  if (!capacityKg) return clamp(percent / 100);
  const { span, below } = windowKg(cal, capacityKg);
  return clamp(((percent / 100) * capacityKg - below) / span);
}

/** Una foto antes y otra después de recargar deben estar como mucho a estas horas de distancia. */
const MAX_PAIR_MS = 12 * 3600_000;

export interface PhotoCalibration {
  /** kg que caben entre el extremo inferior y el superior del visor (null = sin calibrar). */
  kgPerWindow: number | null;
  /** Recargas usadas para calibrar. */
  pairs: number;
}

/**
 * Calibración automática: busca parejas «foto → recarga(s) con cantidad conocida → foto».
 * La subida del pellet en el visor frente a los kg echados da los kg que hay en todo el visor.
 * Se descartan las fotos con el pellet fuera del visor (por debajo o por encima), las subidas pequeñas y las
 * parejas imposibles. Con `now` (posición recién leída, sin guardar) ya cuenta la recarga que se acaba de hacer.
 */
export function photoCalibration(data: AppData, now?: number | null): PhotoCalibration {
  const cap = data.settings.hopperCapacityKg;
  const bagKg = data.settings.bagWeightKg;
  const recs = sortRecords(data.records);
  if (now != null) recs.push({ kind: 'level', id: 'ahora', date: '', createdAt: Date.now(), percent: 0, approximate: false, photo: now, notes: '' });
  const slopes: number[] = [];
  let before: LevelRecord | null = null;
  let added = 0;
  let clean = true;
  for (const r of recs) {
    if (r.kind === 'level' && typeof r.photo === 'number') {
      if (before && added > 0 && clean && r.createdAt - before.createdAt <= MAX_PAIR_MS) {
        const df = r.photo - before.photo!;
        if (before.photo! > 0.02 && r.photo < 0.98 && df >= 0.05) slopes.push(added / df);
      }
      before = r;
      added = 0;
      clean = true;
    } else if (r.kind === 'refill') {
      const kg = r.kg ?? (r.bags != null ? r.bags * bagKg : null);
      if (kg == null) clean = false;
      else added += kg;
    } else if (r.kind === 'level' || r.kind === 'consumption') {
      // Otra lectura o un consumo en medio: la pareja ya no es limpia.
      clean = false;
    }
  }
  const valid = slopes.filter((s) => !cap || (s >= cap * MIN_SHARE && s <= cap * MAX_SHARE));
  if (!valid.length) return { kgPerWindow: null, pairs: 0 };
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { kgPerWindow: Math.round(median * 10) / 10, pairs: valid.length };
}

/**
 * kg en la tolva a partir de la posición en el visor: lo que hay por debajo del visor más la parte que se ve.
 * Sin calibrar se usa lo medido en la DX 18, en proporción a la capacidad.
 */
export function photoKg(fraction: number, cal: PhotoCalibration, capacityKg: number | null): { kg: number | null; percent: number } {
  if (!capacityKg) return { kg: null, percent: Math.round(fraction * 100) };
  const { span, below } = windowKg(cal, capacityKg);
  const kg = Math.min(capacityKg, below + span * fraction);
  return { kg: Math.round(kg), percent: Math.round((kg / capacityKg) * 100) };
}
