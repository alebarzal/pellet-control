import type { Settings } from './types';

/**
 * Datos de fábrica de la Domusa Bioclass iC DX (manual de instalación y uso):
 * - Potencia nominal: «Características técnicas».
 * - Aviso de vaciado del cenicero: «Aviso de vaciado de cenicero» (kg de pellet quemados).
 * - Consumo a potencia nominal: con el depósito de reserva S (370 L, unos 240 kg) la caldera da 67 h
 *   (DX 18), 48 h (DX 25) o 33 h (DX 35) de combustión a potencia nominal.
 */
export interface BoilerSpec {
  label: string;
  kw: number;
  ashAlertKg: number;
  /** kg de pellet por hora con el quemador al 100 %. */
  nominalKgPerHour: number;
}

export const DOMUSA_DX: Record<'18' | '25' | '35', BoilerSpec> = {
  '18': { label: 'DX 18', kw: 17.6, ashAlertKg: 750, nominalKgPerHour: 240 / 67 },
  '25': { label: 'DX 25', kw: 24.8, ashAlertKg: 1000, nominalKgPerHour: 240 / 48 },
  '35': { label: 'DX 35', kw: 33, ashAlertKg: 1000, nominalKgPerHour: 240 / 33 },
};

/** Ficha de la caldera según el modelo escrito en Configuración (p. ej. «Domusa Bioclass iC DX 18»), o null si no se reconoce. */
export function boilerSpec(s: Pick<Settings, 'boilerModel'>): BoilerSpec | null {
  const m = /bioclass.*\bDX\s*(18|25|35)\b/i.exec(s.boilerModel ?? '');
  return m ? DOMUSA_DX[m[1] as keyof typeof DOMUSA_DX] : null;
}
