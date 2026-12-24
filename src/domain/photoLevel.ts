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
 * Depósito de reserva DX S de la Bioclass iC DX: 240 kg (370 L), 404 × 1590 × 920 mm por fuera. Alturas en metros
 * desde el suelo: el embudo guarda unos 16 kg, y de ahí a la rejilla de la tapa la sección es siempre la misma,
 * así que los kg suben por igual con la altura. El visor es solo una parte: hay pellet por debajo y cabe por encima.
 */
const TANK_KG = 240;
const FUNNEL_KG = 16;
const FUNNEL_TOP = 0.302;
const TANK_TOP = 1.54;
const GLASS_BOTTOM = 0.646;
const GLASS_TOP = 1.202;

/** Parte de la tolva llena (0–1) cuando el pellet llega a esa altura del visor (0 = abajo, 1 = arriba). */
function tankShare(fraction: number): number {
  const y = GLASS_BOTTOM + (GLASS_TOP - GLASS_BOTTOM) * fraction;
  return (FUNNEL_KG + ((TANK_KG - FUNNEL_KG) * (y - FUNNEL_TOP)) / (TANK_TOP - FUNNEL_TOP)) / TANK_KG;
}
const BELOW = tankShare(0);
const SPAN = tankShare(1) - BELOW;

/** kg que abarca el visor de abajo arriba, según la capacidad configurada. */
export const windowKg = (capacityKg: number) => SPAN * capacityKg;

/** kg y porcentaje de la tolva a partir de la posición del pellet en el visor. */
export function photoKg(fraction: number, capacityKg: number | null): { kg: number | null; percent: number } {
  const share = BELOW + SPAN * fraction;
  return { kg: capacityKg ? Math.round(share * capacityKg) : null, percent: Math.round(share * 100) };
}

/**
 * Lo contrario de photoKg: a qué altura del visor (0 = abajo, 1 = arriba) se ve el pellet con ese nivel de tolva.
 * 0 también si queda por debajo del visor, y 1 si queda por encima.
 */
export function windowFractionOf(percent: number): number {
  return Math.max(0, Math.min(1, (percent / 100 - BELOW) / SPAN));
}
